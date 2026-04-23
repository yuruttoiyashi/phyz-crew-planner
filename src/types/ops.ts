import type { ProcessKey } from '../constants/processes';

export type EmployeeType = 'full_time' | 'part_time' | 'temp';

export type SkillLevels = Record<ProcessKey, number>;
export type ProcessNeeds = Record<ProcessKey, number>;
export type WorkerAssignmentMap = Record<string, ProcessKey | ''>;

export interface Worker {
  id: string;
  name: string;
  employeeType: EmployeeType;
  siteId: string;
  active: boolean;
  skillLevels: SkillLevels;
  memo: string;
}

export interface DailyRequirement {
  id: string;
  date: string;
  siteId: string;
  processNeeds: ProcessNeeds;
  notes: string;
}

export interface DailyAssignment {
  id: string;
  date: string;
  siteId: string;
  workerAssignments: WorkerAssignmentMap;
  notes: string;
}