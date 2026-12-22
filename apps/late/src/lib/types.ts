export interface LateClass {
  name: string;
  students: string[];
}

export interface LateData {
  date: string;
  classes: LateClass[];
  total: number;
  updatedAt: string;
}

export interface LatePayload {
  date: string;
  classes: LateClass[];
}
