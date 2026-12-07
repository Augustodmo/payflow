import { cnpj, cpf, phone } from '@augustodmo/br-validators';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { type ListQuery, olderThan, toPage } from '../../common/http/pagination.js';
import { newId } from '../../common/ids.js';
import { DATABASE, type Database, type Executor } from '../../database/database.module.js';
import { type Customer, customers } from '../../database/schema.js';
import type { CreateCustomerDto, CustomerResponse } from './customers.dto.js';

export function presentCustomer(customer: Customer): CustomerResponse {
  return {
    object: 'customer',
    id: customer.id,
    name: customer.name,
    email: customer.email,
    document: customer.document,
    documentType: customer.document.length === 11 ? 'cpf' : 'cnpj',
    phone: customer.phone,
    metadata: customer.metadata,
    createdAt: customer.createdAt,
  };
}

function normalizeDocument(value: string): string {
  if (cpf.isValid(value)) return cpf.strip(value);
  if (cnpj.isValid(value)) return cnpj.strip(value);
  throw ApiError.invalid('invalid_document', 'document must be a valid CPF or CNPJ.', 'document');
}

function normalizePhone(value: string): string {
  const e164 = phone.toE164(value);
  if (!e164) {
    throw ApiError.invalid('invalid_phone', 'phone must be a valid Brazilian number.', 'phone');
  }
  return e164;
}

@Injectable()
export class CustomersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(merchantId: string, dto: CreateCustomerDto): Promise<CustomerResponse> {
    const [customer] = await this.db
      .insert(customers)
      .values({
        id: newId('cus'),
        merchantId,
        name: dto.name,
        email: dto.email,
        document: normalizeDocument(dto.document),
        phone: dto.phone ? normalizePhone(dto.phone) : null,
        metadata: dto.metadata ?? {},
      })
      .returning();

    return presentCustomer(customer as Customer);
  }

  async list(merchantId: string, query: ListQuery) {
    const rows = await this.db
      .select()
      .from(customers)
      .where(and(eq(customers.merchantId, merchantId), olderThan(customers, query.startingAfter)))
      .orderBy(desc(customers.createdAt), desc(customers.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit, presentCustomer);
  }

  async get(merchantId: string, id: string): Promise<CustomerResponse> {
    return presentCustomer(await this.find(this.db, merchantId, id));
  }

  /** Loads a customer owned by the merchant. Other merchants' ids look exactly like missing ones. */
  async find(executor: Executor, merchantId: string, id: string): Promise<Customer> {
    const [customer] = await executor
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.merchantId, merchantId)));

    if (!customer) throw ApiError.notFound('customer', id);
    return customer;
  }
}
