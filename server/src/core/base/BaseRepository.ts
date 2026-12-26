import type { FilterQuery, Model, SortOrder, UpdateQuery } from "mongoose";

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PaginateOptions {
  page?: number;
  limit?: number;
  sort?: string;
  order?: "asc" | "desc";
  allowedSortFields?: string[];
  select?: string;
  populate?: string | string[] | Array<{ path: string; select?: string }>;
  includeDeleted?: boolean;
}

export class BaseRepository<T> {
  constructor(protected readonly model: Model<T>) {}

  async findPaginated(
    filter: FilterQuery<T> = {},
    opts: PaginateOptions = {}
  ): Promise<PaginatedResult<T>> {
    const page = Math.max(1, Number(opts.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(opts.limit) || 20));
    const skip = (page - 1) * limit;

    const scopedFilter: FilterQuery<T> = opts.includeDeleted
      ? { ...filter }
      : ({ ...filter, deletedAt: null } as FilterQuery<T>);

    const allowed = opts.allowedSortFields || ["createdAt", "updatedAt", "name", "code"];
    const sortField = opts.sort && allowed.includes(opts.sort) ? opts.sort : "createdAt";
    const sortDir: SortOrder = opts.order === "asc" ? 1 : -1;

    let query = this.model
      .find(scopedFilter)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(limit);

    if (opts.select) query = query.select(opts.select);
    if (opts.populate) {
      if (Array.isArray(opts.populate)) {
        for (const p of opts.populate) {
          query = typeof p === "string" ? query.populate(p) : query.populate(p);
        }
      } else {
        query = query.populate(opts.populate);
      }
    }

    const [data, total] = await Promise.all([
      query.lean<T[]>(),
      this.model.countDocuments(scopedFilter),
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findById(id: string, select?: string): Promise<T | null> {
    let q = this.model.findOne({ _id: id, deletedAt: null } as FilterQuery<T>);
    if (select) q = q.select(select);
    return q.lean<T | null>();
  }

  async create(doc: Partial<T>): Promise<T> {
    const created = await this.model.create(doc);
    return created.toObject() as T;
  }

  async updateById(id: string, update: UpdateQuery<T>): Promise<T | null> {
    return this.model
      .findOneAndUpdate({ _id: id, deletedAt: null } as FilterQuery<T>, update, {
        new: true,
        runValidators: true,
      })
      .lean<T | null>();
  }

  async softDeleteById(id: string): Promise<T | null> {
    return this.model
      .findOneAndUpdate(
        { _id: id, deletedAt: null } as FilterQuery<T>,
        { $set: { deletedAt: new Date() } } as UpdateQuery<T>,
        { new: true }
      )
      .lean<T | null>();
  }
}
