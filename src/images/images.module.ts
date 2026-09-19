import { Global, Module } from '@nestjs/common';
import { ImageProcessor } from './image-processor.js';
import { ImagesService } from './images.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { UploadsController } from './uploads.controller.js';

/** Global: productos y banners lo usan para borrar sus archivos. */
@Global()
@Module({
  controllers: [ProductImagesController, UploadsController],
  providers: [ImageProcessor, ImagesService],
  exports: [ImagesService],
})
export class ImagesModule {}
