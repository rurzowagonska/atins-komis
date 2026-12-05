import 'dotenv/config';
import {
  S3Client,
  HeadObjectCommand
} from '@aws-sdk/client-s3';

// M2 — Object Storage
// Uzupełnij kod samodzielnie.
// Nie wpisuj sekretów bezpośrednio do pliku.

// TODO 1:
// Sprawdź, czy istnieją wymagane zmienne środowiskowe:
// AWS_ENDPOINT_URL_S3
// AWS_REGION
// AWS_ACCESS_KEY_ID
// AWS_SECRET_ACCESS_KEY
// S3_BUCKET

// TODO 2:
// Utwórz klienta S3Client.
// W konfiguracji użyj:
// endpoint
// region
// credentials
// forcePathStyle: true

// TODO 3:
// Wskaż istniejący object key z bucketu.
// Na początku możesz użyć jednego znanego klucza testowego.

// TODO 4:
// Utwórz HeadObjectCommand.

// TODO 5:
// Wyślij komendę przez klienta S3.

// TODO 6:
// Jeśli obiekt istnieje, wyświetl informację:
// Object Storage: OK

// TODO 7:
// Obsłuż błąd dla nieistniejącego object key.
// Nie zakładaj automatycznie, że błąd oznacza problem z credentials.

console.log('TODO: zaimplementuj test dostępu do Object Storage.');
