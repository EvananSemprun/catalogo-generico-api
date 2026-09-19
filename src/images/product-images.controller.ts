import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { OkView } from '../common/dto/ok.view.js';
import { ReorderDto } from '../common/dto/reorder.dto.js';
import { UpdateImageAltDto } from './dto/image.dto.js';
import { ImageRemovalResult, ProductImageView } from './image.view.js';
import { ImagesService } from './images.service.js';
import {
  ApiImageUpload,
  requireFile,
  UPLOAD_OPTIONS,
  UploadTooLargeFilter,
  type UploadedImage,
} from './upload-limits.js';

@ApiTags('admin: imágenes')
@ApiCookieAuth('session')
@UseFilters(UploadTooLargeFilter)
@Controller('admin/products/:productId/images')
export class ProductImagesController {
  constructor(private readonly images: ImagesService) {}

  @Post()
  @ApiImageUpload()
  @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
  upload(
    @Param('productId') productId: string,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<ProductImageView> {
    return this.images.uploadProductImage(productId, requireFile(file));
  }

  // Antes de ':id' para que "reorder" no se lea como un id.
  @Patch('reorder')
  async reorder(@Param('productId') productId: string, @Body() dto: ReorderDto): Promise<OkView> {
    await this.images.reorder(productId, dto.ids);
    return { ok: true };
  }

  @Patch(':id')
  updateAlt(
    @Param('productId') productId: string,
    @Param('id') id: string,
    @Body() dto: UpdateImageAltDto,
  ): Promise<ProductImageView> {
    return this.images.updateAlt(productId, id, dto.alt ?? null);
  }

  @Delete(':id')
  remove(
    @Param('productId') productId: string,
    @Param('id') id: string,
  ): Promise<ImageRemovalResult> {
    return this.images.remove(productId, id);
  }
}
