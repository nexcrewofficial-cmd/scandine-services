import { UserRole, Gender, EmploymentType } from './user.enum.js';

export interface IUserEmergencyContact {
  name: string;
  phone: string;
  relation: string;
}

export interface IUser {
  _id?: string;
  venueId?: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  avatarUrl?: string;
  dateOfBirth?: Date;
  gender?: Gender;
  passwordHash?: string;
  pinCodeHash?: string;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string;
  lastLoginAt?: Date;
  failedLoginAttempts?: number;
  accountLockedUntil?: Date;
  role: UserRole;
  customPermissions?: string[];
  employeeId?: string;
  hireDate?: Date;
  employmentType?: EmploymentType;
  hourlyRate?: number;
  emergencyContact?: IUserEmergencyContact;
  language?: string;
  theme?: 'LIGHT' | 'DARK' | 'SYSTEM';
  isActive: boolean;
  isDelete: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
  createdBy?: string;
}

export interface StaffCreationResponse {
  venueId: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string | null;
  gender: Gender | null;
  role: UserRole;
}

export interface StaffDetailResponse extends StaffCreationResponse {
  _id: string;
  customPermissions: string[];
  employmentType: EmploymentType;
  hourlyRate: number;
  language: string;
  theme: NonNullable<IUser["theme"]>;
  isActive: boolean;
}

export type UpdateStaffInput = Partial<Pick<IUser,
  "firstName" | "lastName" | "email" | "phoneNumber" | "gender" | "role" |
  "customPermissions" | "employmentType" | "hourlyRate" | "language" | "theme"
>> & {
  password?: string;
  pinCode?: string;
};
