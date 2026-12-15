import { randomUUID } from 'node:crypto';

export type IdPrefix = 'usr' | 'evt' | 'tkt' | 'sag' | 'pay' | 'obx' | 'key';

export const newId = (prefix: IdPrefix): string => `${prefix}_${randomUUID().replaceAll('-', '')}`;
