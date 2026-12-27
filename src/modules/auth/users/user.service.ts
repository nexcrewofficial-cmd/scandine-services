import { AuthenticatedUser } from "../../../shared/middlewares/auth.middleware.js";
import { authorizeStaffMutation } from "./user.authorization.js";
import { FilterQuery } from "mongoose";
import bcrypt from "bcryptjs";
import { UserModel, IUserDocument } from "./user.model.js";
import type { StaffCreationResponse, StaffDetailResponse, UpdateStaffInput } from "./user.interface.js";
import { AppError, errorMessage } from "../../../shared/constants/messages.constant.js";
import { generateAPIError } from "../../../shared/middlewares/app-error.js";
import {
  RegisterStaffDTO,
  UserRole,
  EmploymentType,
  StaffQueryFilters,
  ListResult,
} from "@scan-and-dine/shared-types";
import {
  parsePaginationQuery,
  parseBooleanFilter,
  escapeRegex,
} from "../../../shared/utils/query.util.js";

export class UserService {
  static async getStaffByVenue(
    venueId: string,
    rawQuery: StaffQueryFilters = {}
  ): Promise<ListResult<"staff", IUserDocument>> {
    const { limit, skip, hasPaging, search, sort } = parsePaginationQuery(rawQuery, {
      createdAt: -1,
    });

    const query: FilterQuery<IUserDocument> = { venueId, deletedAt: null };

    if (rawQuery.role && typeof rawQuery.role === "string") {
      query.role = rawQuery.role as UserRole;
    }

    if (rawQuery.employmentType && typeof rawQuery.employmentType === "string") {
      query.employmentType = rawQuery.employmentType as EmploymentType;
    }

    const isActive = parseBooleanFilter(rawQuery.isActive);
    if (isActive !== undefined) {
      query.isActive = isActive;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { firstName: regex },
        { lastName: regex },
        { email: regex },
        { phoneNumber: regex },
        { employeeId: regex },
      ];
    }

    const total = await UserModel.countDocuments(query);
    const mQuery = UserModel.find(query)
      .select("-passwordHash -pinCodeHash -twoFactorSecret")
      .sort(sort);

    if (hasPaging) {
      mQuery.skip(skip).limit(limit);
    }

    const data = await mQuery;

    return {
      staff: data,
      totalCount: total,
    };
  }

  static async getStaffById(venueId: string, userId: string): Promise<StaffDetailResponse> {
    const user = await UserModel.findOne({ _id: userId, venueId, deletedAt: null }).select(
      "_id venueId firstName lastName email phoneNumber gender role customPermissions employmentType hourlyRate language theme isActive"
    );
    if (!user) {
      throw AppError.notFound(errorMessage.notFound("Staff member"));
    }
    return this.toStaffDetailResponse(user);
  }

  private static toStaffDetailResponse(user: IUserDocument): StaffDetailResponse {
    return {
      _id: String(user._id),
      venueId: String(user.venueId),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      gender: user.gender ?? null,
      role: user.role,
      customPermissions: user.customPermissions ?? [],
      employmentType: user.employmentType ?? EmploymentType.FULL_TIME,
      hourlyRate: user.hourlyRate ?? 0,
      language: user.language ?? "en",
      theme: user.theme ?? "SYSTEM",
      isActive: user.isActive,
    };
  }

  static async createStaff(venueId: string, data: RegisterStaffDTO, actor: AuthenticatedUser): Promise<StaffCreationResponse> {
    await authorizeStaffMutation(actor, venueId, undefined, data.role);
    const existing = await UserModel.findOne({ venueId, email: data.email.toLowerCase() });
    if (existing) {
      throw AppError.conflict(errorMessage.emailInUse);
    }

    const salt = await bcrypt.genSalt(10);
    const pinCodeHash = await bcrypt.hash(data.pinCode, salt);
    const passwordHash = data.password ? await bcrypt.hash(data.password, salt) : undefined;

    const user = await UserModel.create({
      ...data,
      venueId,
      pinCodeHash,
      passwordHash,
    });

    return {
      venueId: String(user.venueId),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      gender: user.gender ?? null,
      role: user.role,
    };
  }

  static async updateStaff(
    venueId: string,
    userId: string,
    data: UpdateStaffInput,
    actor: AuthenticatedUser
  ): Promise<StaffDetailResponse> {
    await authorizeStaffMutation(actor, venueId);
    const user = await UserModel.findOne({ _id: userId, venueId, deletedAt: null }).select(
      "-passwordHash -pinCodeHash -twoFactorSecret"
    );
    if (!user) {
      throw AppError.notFound(errorMessage.notFound("Staff member"));
    }

    await authorizeStaffMutation(actor, venueId, user.role, data.role);

    if (data.firstName !== undefined) user.firstName = data.firstName;
    if (data.lastName !== undefined) user.lastName = data.lastName;
    if (data.email !== undefined) user.email = data.email.toLowerCase();
    if (data.role !== undefined) user.role = data.role;
    if (data.hourlyRate !== undefined) user.hourlyRate = data.hourlyRate;
    if (data.phoneNumber !== undefined) user.phoneNumber = data.phoneNumber;
    if (data.gender !== undefined) user.gender = data.gender;
    if (data.customPermissions !== undefined) user.customPermissions = data.customPermissions;
    if (data.employmentType !== undefined) user.employmentType = data.employmentType;
    if (data.language !== undefined) user.language = data.language;
    if (data.theme !== undefined) user.theme = data.theme;

    if (data.password || data.pinCode) {
      const salt = await bcrypt.genSalt(10);
      if (data.password) {
        user.passwordHash = await bcrypt.hash(data.password, salt);
      }
      if (data.pinCode) {
        user.pinCodeHash = await bcrypt.hash(data.pinCode, salt);
      }
    }

    try {
      await user.save();
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        return await generateAPIError(errorMessage.emailInUse, 409);
      }
      throw error;
    }
    return this.toStaffDetailResponse(user);
  }

  static async deactivateStaff(venueId: string, userId: string, actor: AuthenticatedUser): Promise<void> {
    await authorizeStaffMutation(actor, venueId);
    const target = await UserModel.findOne({ _id: userId, venueId, deletedAt: null });
    if (!target) {
      throw AppError.notFound(errorMessage.notFound("Staff member"));
    }
    await authorizeStaffMutation(actor, venueId, target.role);
    const user = await UserModel.findOneAndUpdate(
      { _id: userId, venueId, deletedAt: null, role: target.role },
      { isActive: false, isDelete: true, deletedAt: new Date() }
    );
    if (!user) {
      throw AppError.notFound(errorMessage.notFound("Staff member"));
    }
  }
}
