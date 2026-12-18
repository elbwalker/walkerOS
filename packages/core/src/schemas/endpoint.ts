import { z } from './validation';
import { SECURE_URL } from '../secureUrl';

export const SecureUrlSchema = z
  .string()
  .url()
  .regex(
    SECURE_URL,
    'An endpoint that receives a credential takes https, or http to a loopback host',
  );
