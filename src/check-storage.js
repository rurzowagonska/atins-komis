import 'dotenv/config';
import {
  S3Client,
  HeadObjectCommand,
  GetObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// TODO 1: sprawdź wymagane zmienne środowiskowe
const required = [
  'AWS_ENDPOINT_URL_S3',
  'AWS_REGION',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'S3_BUCKET'
];

const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error('Brak zmiennych środowiskowych:', missing.join(', '));
  process.exit(1);
}

// TODO 2: klient S3
const storage = new S3Client({
  endpoint: process.env.AWS_ENDPOINT_URL_S3,
  region: process.env.AWS_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

// TODO 3: object key (z argumentu albo domyślny testowy)
const objectKey = process.argv[2] ?? 'null';

// TODO 4: komenda HeadObject
const command = new HeadObjectCommand({
  Bucket: process.env.S3_BUCKET,
  Key: objectKey
});

try {
  // TODO 5: wysłanie komendy
  const result = await storage.send(command);

  // TODO 6: obiekt istnieje
  console.log('Object Storage: OK');
  console.log('  bucket:', process.env.S3_BUCKET);
  console.log('  key:', objectKey);
  console.log('  size:', result.ContentLength, 'B');
  console.log('  type:', result.ContentType);

  // M2.6: presigned URL (tylko dla istniejącego obiektu)
  const expiresIn = 300;
  const imageUrl = await getSignedUrl(
    storage,
    new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: objectKey
    }),
    { expiresIn }
  );

  console.log(`Presigned URL (ważny ${expiresIn} s):`);
  console.log(imageUrl);
} catch (err) {
  // TODO 7: rozróżnij przyczyny błędu
  const status = err.$metadata?.httpStatusCode;

  if (err.name === 'NotFound' || status === 404) {
    console.error(`Object Storage: połączenie działa, ale brak obiektu "${objectKey}".`);
    console.error('To nie jest problem z credentials. Sprawdź nazwę bucketu i object key.');
  } else if (status === 403) {
    console.error('Object Storage: odmowa dostępu (403).');
    console.error('Sprawdź AWS_ACCESS_KEY_ID i AWS_SECRET_ACCESS_KEY oraz uprawnienia credentiala.');
  } else {
    console.error('Object Storage: inny błąd.');
    console.error('  name:', err.name);
    console.error('  status:', status);
    console.error('  message:', err.message);
    console.error('Sprawdź AWS_ENDPOINT_URL_S3 i AWS_REGION.');
  }
  process.exit(1);
}