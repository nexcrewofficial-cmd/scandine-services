import { UserRole, Gender } from "../users/user.enum.js";

export interface AdminLoginDTO {
  email: string;
  passwordHash?: string;
  password?: string;
}

export interface StaffPinLoginDTO {
  venueId: string;
  pinCode: string;
  employeeId?: string;
}

export interface RefreshTokenDTO {
  refreshToken: string;
}

export interface DeviceAuthDTO {
  deviceUUID: string;
  phoneNumber?: string;
  venueId?: string;
}

export interface RegisterStaffDTO {
  venueId: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  gender?: Gender;
  password?: string;
  pinCode: string;
  role: UserRole;
  hourlyRate?: number;
}

export interface JwtAuthPayload {
  userId: string;
  venueId?: string;
  role: UserRole;
  email: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    role: UserRole;
    venueId?: string;
  };
}
