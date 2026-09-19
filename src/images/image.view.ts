export class ProductImageView {
  id: string;
  url: string;
  thumbUrl: string;
  alt: string | null;
  sortOrder: number;
}

/** Imagen suelta subida (logo, banner...): la URL se guarda después en su entidad. */
export class UploadedAsset {
  url: string;
  storageKey: string;
}

export class ImageRemovalResult {
  /** true si era la última imagen de un producto publicado y por eso se despublicó. */
  productDeactivated: boolean;
}
