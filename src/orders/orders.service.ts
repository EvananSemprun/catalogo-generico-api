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
/** El mismo mensaje para inexistente, inactivo o no asignado: no revela qué adicional existe. */
const ADDON_NOT_AVAILABLE =
  'Uno de los adicionales elegidos ya no está disponible. Actualiza el catálogo e intenta de nuevo.';

/** Una línea es variante + CONJUNTO de adicionales: el orden en que llegan los ids no importa. */
const lineKey = (variantId: string, addonIds: string[]): string =>
  `${variantId}|${[...addonIds].sort().join(',')}`;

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
    // maxItemsPerOrder cuenta LÍNEAS (variante + conjunto de adicionales).
    if (dto.items.length > settings.maxItemsPerOrder) {
      throw new BadRequestException(
        `El pedido admite como máximo ${settings.maxItemsPerOrder} productos distintos`,
      );
    }
    const items = dto.items.map((item) => ({ ...item, addonIds: item.addonIds ?? [] }));
    // La misma línea repetida no tiene sentido y la misma variante con OTRO conjunto sí (dos
    // monturas iguales, una con filtro y otra sin). Los topes se aplican abajo, por variante.
    const keys = new Set(items.map((item) => lineKey(item.variantId, item.addonIds)));
    if (keys.size !== items.length) {
      throw new BadRequestException('Hay productos repetidos en el pedido');
    }

    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: [...new Set(items.map((item) => item.variantId))] } },
      include: { product: { include: { category: true } } },
    });
    const variantsById = new Map(variants.map((variant) => [variant.id, variant]));
    for (const variant of variantsById.values()) {
      const purchasable = variant.active && variant.product.active && variant.product.category.active;
      if (!purchasable) throw new BadRequestException(NOT_AVAILABLE);
    }
    if (items.some((item) => !variantsById.has(item.variantId))) {
      throw new BadRequestException(NOT_AVAILABLE);
    }

    // Topes por VARIANTE, sumando todas sus líneas: partir la cantidad en líneas con distintos
    // adicionales no debe saltarse maxQtyPerItem ni el stock.
    const quantityByVariant = new Map<string, number>();
    for (const item of items) {
      quantityByVariant.set(item.variantId, (quantityByVariant.get(item.variantId) ?? 0) + item.quantity);
    }
    for (const [variantId, quantity] of quantityByVariant) {
      const variant = variantsById.get(variantId)!;
      if (quantity > settings.maxQtyPerItem) {
        throw new BadRequestException(
          `Se pueden pedir como máximo ${settings.maxQtyPerItem} unidades por producto`,
        );
      }
      if (quantity > variant.stock) {
        throw new BadRequestException(`No hay suficiente disponibilidad de ${variant.product.name}`);
      }
    }

    const addonsFor = await this.loadAddons(items, variants.map((variant) => variant.productId));

    const lines = items.map((item) => {
      const variant = variantsById.get(item.variantId)!;
      const addons = addonsFor(item.addonIds, variant.productId);
      // El precio SIEMPRE sale de la BD. Decimal, nunca float.
      const unitPrice = addons.reduce(
        (sum, addon) => sum.add(addon.price),
        variant.priceOverride ?? variant.product.basePrice,
      );
      return {
        variantId: variant.id,
        productId: variant.productId,
        productName: variant.product.name,
        categoryName: variant.product.category.name,
        variantLabel: buildVariantLabel(variant.optionValues),
        unitPrice,
        // Copia del costo (solo para las estadísticas del admin; nunca sale en la respuesta).
        unitCost: variant.cost,
        quantity: item.quantity,
        lineTotal: unitPrice.mul(item.quantity),
        addons,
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
      items: {
        create: lines.map(({ addons, ...line }) => ({
          ...line,
          // Copia de nombre y precio: renombrar o cambiar el precio después no altera el pedido.
          addons: { create: addons.map((addon) => ({ addonId: addon.id, name: addon.name, price: addon.price })) },
        })),
      },
    });

    const money = (amount: Prisma.Decimal) => formatMoney(amount.toFixed(2), settings);
    // El MISMO texto va al comprobante y al WhatsApp: sale de la tasa guardada en el pedido.
    const secondaryTotal = secondary
      ? formatSecondaryMoney(secondary.total, {
          name: secondary.name,
          decimals: settings.secondaryCurrencyDecimals,
          locale: settings.locale,
        })
      : undefined;
    return {
      code: order.code,
      total: total.toFixed(2),
      // Apagada, la respuesta es la de la v1.0.0 (sin la clave).
      ...(secondaryTotal ? { secondaryTotal } : {}),
      whatsappUrl: buildWhatsappUrl({
        whatsappNumber: settings.whatsappNumber,
        template: settings.whatsappMessageTemplate,
        code: order.code,
        customerName: dto.customerName,
        total: money(total),
        secondaryTotal,
        items: lines.map((line) => ({
          quantity: line.quantity,
          productName: line.productName,
          variantLabel: line.variantLabel,
          addonNames: line.addons.map((addon) => addon.name),
          lineTotal: money(line.lineTotal),
        })),
      }),
    };
  }

  /**
   * Carga en UNA consulta los adicionales pedidos (activos) con su asignación a los productos del
   * pedido, y devuelve una función que resuelve los de cada línea en el orden del admin
   * (sortOrder, después id). Inexistente, inactivo o no asignado → el mismo 400.
   */
  private async loadAddons(items: { addonIds: string[] }[], productIds: string[]) {
    const ids = [...new Set(items.flatMap((item) => item.addonIds))];
    const found = ids.length
      ? await this.prisma.addon.findMany({
          where: { id: { in: ids }, active: true },
          select: {
            id: true,
            name: true,
            price: true,
            sortOrder: true,
            products: { where: { productId: { in: productIds } }, select: { productId: true } },
          },
        })
      : [];
    const byId = new Map(found.map((addon) => [addon.id, addon]));

    return (addonIds: string[], productId: string) =>
      addonIds
        .map((id) => {
          const addon = byId.get(id);
          const assigned = addon?.products.some((link) => link.productId === productId);
          if (!addon || !assigned) throw new BadRequestException(ADDON_NOT_AVAILABLE);
          return addon;
        })
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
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
        // También un adicional borrado en ese instante.
        if (known && error.code === 'P2003') throw new BadRequestException(NOT_AVAILABLE);
        const collision = known && error.code === 'P2002';
        if (!collision || attempt >= MAX_CODE_ATTEMPTS) throw error;
      }
    }
  }
}
