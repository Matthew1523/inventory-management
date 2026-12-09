import multer from "multer";
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const IMAGE_DB_HOST = "https://xrawqgtalxdzglaaablt.storage.supabase.co/storage/v1/s3"

const client = new S3Client({
  forcePathStyle: true,
  region: 'ca-central-1',
  endpoint: 'https://xrawqgtalxdzglaaablt.storage.supabase.co/storage/v1/s3',
  credentials: {
    accessKeyId: 'c8b76b9ddea39b7991967f3db63d2a7d',
    secretAccessKey: '43edea98c84090b34eebd9d7d37fb3f2b7426401d99a656d90d3777fb7795de2',
  }
})



const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (req, file, cb) =>
      file.mimetype.startsWith('image/') ? cb(null, true) : cb(new HttpError(400, 'Only image files are allowed')),
  });


const uploadImage = async (fileBuffer, fileName) => {
  const params = {
    Bucket: 'item-img',
    Key: fileName,
    Body: fileBuffer,
    ContentType: 'image/jpeg', // Or detect dynamically
  };

  await client.send(new PutObjectCommand(params));
};
