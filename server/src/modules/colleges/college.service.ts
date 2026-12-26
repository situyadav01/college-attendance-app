import { conflict } from "../../core/errors";
import { CollegeModel, type ICollege } from "./college.model";

export interface CreateSingleCollegeInput {
  name: string;
  code: string;
  city: string;
  logoUrl?: string;
}

/**
 * Service-layer guard ensuring this single-college installation can never hold
 * more than one College record (reinforced by the unique `singletonKey` DB index).
 */
export async function createSingleCollege(input: CreateSingleCollegeInput): Promise<ICollege> {
  const existingCount = await CollegeModel.countDocuments({ deletedAt: null });
  if (existingCount > 0) {
    throw conflict("This installation already has a college configured. Only one college is allowed.");
  }

  return CollegeModel.create({
    singletonKey: "primary",
    name: input.name,
    code: input.code,
    city: input.city,
    logoUrl: input.logoUrl || "",
    status: "active",
  });
}

export async function getPrimaryCollege(): Promise<ICollege | null> {
  return CollegeModel.findOne({ deletedAt: null }).lean<ICollege | null>();
}
