import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { Inject, Injectable } from '@nestjs/common';
import type { JsonValue } from '@prisma/orm-postgres/contract-types';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/prisma.js';

const asClaims = (value: unknown): Record<string, unknown> | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
};

@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const token = await this.db.orm.public.RefreshToken.where({ id }).first();
    if (!token) {
      return undefined;
    }

    return {
      id: token.id,
      familyId: token.familyId,
      userId: token.userId,
      createdAt: token.createdAt,
      expiresAt: token.expiresAt,
      familyExpiresAt: token.familyExpiresAt,
      usedAt: token.usedAt ?? undefined,
      claims: asClaims(token.claims),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.orm.public.RefreshTokenFamily.upsert({
        create: {
          id: record.familyId,
          userId: record.userId,
          expiresAt: record.familyExpiresAt,
        },
        update: {
          userId: record.userId,
          expiresAt: record.familyExpiresAt,
        },
      });

      await tx.orm.public.RefreshToken.create({
        id: record.id,
        familyId: record.familyId,
        userId: record.userId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        familyExpiresAt: record.familyExpiresAt,
        usedAt: record.usedAt ?? null,
        claims: (record.claims ?? null) as JsonValue | null,
      });
    });
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const updated = await this.db.orm.public.RefreshToken.where((token, { fns }) =>
      fns.and(token.id.eq(id), token.usedAt.isNull()),
    ).updateFirst({ usedAt: at });

    return updated !== null;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    const revokedAt = new Date();
    await this.db.orm.public.RefreshTokenFamily.upsert({
      create: { id: familyId, revokedAt },
      update: { revokedAt },
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const family = await this.db.orm.public.RefreshTokenFamily.where({ id: familyId })
      .select('revokedAt')
      .first();

    return family?.revokedAt !== null && family?.revokedAt !== undefined;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.db.orm.public.RefreshTokenFamily.where({ userId }).updateAll({
      revokedAt: new Date(),
    });
  }
}
