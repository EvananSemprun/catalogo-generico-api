import { Controller, Post, Query, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { UploadAssetQuery } from './dto/image.dto.js';
import { UploadedAsset } from './image.view.js';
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
@Controller('admin/uploads')
export class UploadsController {
  constructor(private readonly images: ImagesService) {}

  /** Sube una imagen suelta (logo, banner...). Devuelve la URL para guardarla en su entidad. */
  @Post()
  @ApiImageUpload()
  @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
  upload(
    @Query() query: UploadAssetQuery,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<UploadedAsset> {
    return this.images.uploadAsset(query.purpose, requireFile(file));
  }
}
