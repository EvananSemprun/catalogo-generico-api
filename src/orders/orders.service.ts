import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { formatMoney } from '../common/money/format-money.js';
import {
  formatSecondaryMoney,
  isSecondaryEnabled,
  toSecondary,
} from '../common/money/secondary-money.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildVariantLabel } from '../products/variants/option-key.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateOrderDto } from './dto/create-order.dto.js';
import { toInternationalPhone } from './customer-phone.js';
import { generateOrderCode } from './order-code.js';
import type { CreatedOrder } from './order.view.js';
import { buildWhatsappUrl } from './whatsapp-message.js';

const MAX_CODE_ATTEMPTS = 5;
const NOT_AVAILABLE =
  'Uno de los productos ya no está disponible. Actualiza el catálogo e intenta de nuevo.';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Crea un pedido PENDIENTE desde el catálogo público.
   * - Precios, total, estado y código los decide el servidor.
   * - NO descuenta stock: se descuenta al confirmar el admin. Si el pedido público reservara
   *   stock, cualquiera podría vaciar la tienda con pedidos falsos.
   */
  async create(dto: CreateOrderDto, clientIp: string): Promise<CreatedOrder> {
    const settings = await this.settings.get();

    if (!settings.whatsappNumber) {
      this.logger.error('Pedido rechazado: la tienda no tiene WhatsApp configurado');
      throw new ServiceUnavailableException(
        'La tienda todavía no configuró su WhatsApp. Intenta más tarde.',
      );
    }
    if (settings.requireCustomerData && (!dto.customerName || !dto.customerPhone)) {
      throw new BadRequestException('Para hacer el pedido necesitamos tu nombre y tu teléfono');
    }
    const customerPhone =
      dto.customerPhone === undefined ? null : toInternationalPhone(dto.customerPhone, settings.phoneCountryCode);
    if (dto.customerPhone !== undefined && customerPhone === null) {
      throw new BadRequestException('El teléfono no es válido: revisa la cantidad de dígitos');
    }
    if (dto.items.length > settings.maxItemsPerOrder) {
      throw new BadRequestException(
        `El pedido admite como máximo ${settings.maxItemsPerOrder} productos distintos`,
      );
    }

    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: dto.items.map((item) => item.variantId) } },
      include: { product: { include: { category: true } } },
    });
    const variantsById = new Map(variants.map((variant) => [variant.id, variant]));

    const lines = dto.items.map((item) => {
      const variant = variantsById.get(item.variantId);
      const purchasable =
        variant?.active && variant.product.active && variant.product.category.active;
      if (!variant || !purchasable) throw new BadRequestException(NOT_AVAILABLE);
      if (item.quantity > settings.maxQtyPerItem) {
        throw new BadRequestException(
          `Se pueden pedir como máximo ${settings.maxQtyPerItem} unidades por producto`,
        );
      }
      if (item.quantity > variant.stock) {
        throw new BadRequestException(
          `No hay suficiente disponibilidad de ${variant.product.name}`,
        );
      }
      // El precio SIEMPRE sale de la BD. Decimal, nunca float.
      const unitPrice = variant.priceOverride ?? variant.product.basePrice;
      return {
        variantId: variant.id,
        productId: variant.productId,
        productName: variant.product.name,
        categoryName: variant.product.category.name,
        variantLabel: buildVariantLabel(variant.optionValues),
        unitPrice,
        quantity: item.quantity,
        lineTotal: unitPrice.mul(item.quantity),
      };
    });
    const total = lines.reduce((sum, line) => sum.add(line.lineTotal), new Prisma.Decimal(0));

    // Copia de la segunda moneda: cambiar la tasa después no altera este pedido. El total se
    // convierte UNA vez (no por línea), igual que en la web.
    const secondary = isSecondaryEnabled(settings)
      ? {
          name: settings.secondaryCurrencyName,
          rate: settings.secondaryCurrencyRate,
          total: toSecondary(total, settings.secondaryCurrencyRate, settings.secondaryCurrencyDecimals),
        }
      : null;

    const order = await this.createWithUniqueCode({
      status: 'PENDING',
      customerName: dto.customerName ?? null,
      customerPhone,
      total,
      secondaryCurrencyName: secondary?.name ?? null,
      secondaryRate: secondary?.rate ?? null,
      secondaryTotal: secondary?.total ?? null,
      clientIp,
      items: { create: lines },
    });

    const money = (amount: Prisma.Decimal) => formatMoney(amount.toFixed(2), settings);
    return {
      code: order.code,
      total: total.toFixed(2),
      whatsappUrl: buildWhatsappUrl({
        whatsappNumber: settings.whatsappNumber,
        template: settings.whatsappMessageTemplate,
        code: order.code,
        customerName: dto.customerName,
        total: money(total),
        secondaryTotal: secondary
          ? formatSecondaryMoney(secondary.total, {
              name: secondary.name,
              decimals: settings.secondaryCurrencyDecimals,
              locale: settings.locale,
            })
          : undefined,
        items: lines.map((line) => ({
          quantity: line.quantity,
          productName: line.productName,
          variantLabel: line.variantLabel,
          lineTotal: money(line.lineTotal),
        })),
      }),
    };
  }

  /** El código es aleatorio: ante una colisión (P2002 sobre `code`) se genera otro. */
  private async createWithUniqueCode(data: Omit<Prisma.OrderCreateInput, 'code'>) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.order.create({ data: { ...data, code: generateOrderCode() } });
      } catch (error) {
        const known = error instanceof Prisma.PrismaClientKnownRequestError;
        // P2003: la variante se borró entre la validación y el insert (el admin borró el
        // producto en ese instante). Para el visitante es "ya no está disponible", no un 409.
        if (known && error.code === 'P2003') throw new BadRequestException(NOT_AVAILABLE);
        const collision = known && error.code === 'P2002';
        if (!collision || attempt >= MAX_CODE_ATTEMPTS) throw error;
      }
    }
  }
}
