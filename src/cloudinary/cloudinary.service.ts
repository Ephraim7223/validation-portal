import { Injectable } from '@nestjs/common';
import { UploadApiErrorResponse, UploadApiResponse, v2 } from 'cloudinary';
import toStream = require('buffer-to-stream');

@Injectable()
export class CloudinaryService {
  async upload(
    file: Express.Multer.File,
  ): Promise<UploadApiResponse | UploadApiErrorResponse> {
    if (!file || !file.buffer) {
      return Promise.reject('File or buffer is undefined');
    }

    return new Promise((resolve, reject) => {
      const upload = v2.uploader.upload_stream((error, result) => {
        if (error) return reject(error);
        return resolve(result);
      });

      toStream(file.buffer).pipe(upload);
    });
  }

  async delete(
    publicId: string,
    resourceType: 'image' | 'raw' | 'video' = 'image',
  ) {
    if (!publicId) return null;

    const primary = await v2.uploader.destroy(publicId, {
      resource_type: resourceType,
    });

    if (primary?.result === 'ok' || resourceType !== 'image') {
      return primary;
    }

    const raw = await v2.uploader.destroy(publicId, { resource_type: 'raw' });
    if (raw?.result === 'ok') return raw;

    return primary;
  }
}
