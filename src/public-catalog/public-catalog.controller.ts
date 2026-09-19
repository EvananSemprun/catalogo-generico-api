import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { PublicProductsQuery } from './dto/public-products.query.js';
import { PublicCatalogService } from './public-catalog.service.js';
import {
  PublicBanner,
  PublicCategory,
  PublicProductDetail,
  PublicProductPage,
} from './public.view.js';

/** Cloudflare absorbe los picos cuando un link se comparte mucho; 30 s de desfase es aceptable. */
const PUBLIC_CACHE = 'public, max-age=30';

@ApiTags('público')
@Public()
@Controller('public')
export class PublicCatalogController {
  constructor(private readonly catalog: PublicCatalogService) {}

  @Get('products')
  @Header('Cache-Control', PUBLIC_CACHE)
  listProducts(@Query() query: PublicProductsQuery): Promise<PublicProductPage> {
    return this.catalog.listProducts(query);
  }

  @Get('products/:slug')
  @Header('Cache-Control', PUBLIC_CACHE)
  getProduct(@Param('slug') slug: string): Promise<PublicProductDetail> {
    return this.catalog.getProduct(slug);
  }

  @Get('categories')
  @Header('Cache-Control', PUBLIC_CACHE)
  listCategories(): Promise<PublicCategory[]> {
    return this.catalog.listCategories();
  }

  @Get('banners')
  @Header('Cache-Control', PUBLIC_CACHE)
  listBanners(): Promise<PublicBanner[]> {
    return this.catalog.listBanners();
  }
}
