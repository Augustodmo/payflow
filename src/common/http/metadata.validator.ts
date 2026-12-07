import { registerDecorator, type ValidationOptions } from 'class-validator';

const MAX_KEYS = 20;
const MAX_KEY_LENGTH = 40;
const MAX_VALUE_LENGTH = 500;

/** Free-form key/value pairs the merchant can attach to objects, with Stripe-like limits. */
export function IsMetadata(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isMetadata',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be an object with up to ${MAX_KEYS} string values (keys up to ${MAX_KEY_LENGTH} chars, values up to ${MAX_VALUE_LENGTH})`,
        ...options,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;

          const entries = Object.entries(value);
          return (
            entries.length <= MAX_KEYS &&
            entries.every(
              ([key, item]) =>
                key.length > 0 &&
                key.length <= MAX_KEY_LENGTH &&
                typeof item === 'string' &&
                item.length <= MAX_VALUE_LENGTH,
            )
          );
        },
      },
    });
  };
}
