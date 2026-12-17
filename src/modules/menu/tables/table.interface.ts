export interface TableResponse {
  _id: string;
  tableNumber: string;
  slug: string;
  capacity: number;
  isActive: boolean;
}

export interface TableListItem extends TableResponse {
  venueId: string;
}

export interface TableListResult<TTable = TableListItem> {
  tables: TTable[];
  totalCount: number;
}

export interface CreateTableInput {
  tableNumber: string;
  capacity: number;
  isActive?: boolean;
}

export interface UpdateTableInput {
  tableNumber?: string;
  capacity?: number;
  isActive?: boolean;
}
