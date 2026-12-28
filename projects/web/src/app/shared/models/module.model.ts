export interface CreateModuleRequest {
  title: string;
  orderIndex?: number | null;
}

export interface UpdateModuleRequest {
  title?: string | null;
  orderIndex?: number | null;
}

/** Every visible module of the course, in the new order. */
export interface ReorderModulesRequest {
  moduleIds: string[];
}

/** Modules and their lessons, titles only, saved whole or not at all. */
export interface CreateOutlineRequest {
  modules: { title: string; lessons: string[] }[];
}

export interface CreateOutlineResponse {
  addedModules: number;
  addedLessons: number;
  /** The new modules, and those that got a lesson. */
  changedModuleIds: string[];
}

export interface ModuleResponse {
  id: string;
  courseId: string;
  title: string;
  orderIndex: number;
  lessonCount?: number | null;
  // Returned when GET /modules/{id}?expand=submissionCount and the caller teaches the course:
  // student submissions inside, drafts included.
  submissionCount?: number | null;
  // Returned when ?expand=boardNoteCount and the caller teaches the course: notes on the boards inside.
  boardNoteCount?: number | null;
  createdAt: number;
  updatedAt: number;
}

/** Tokens the module GET endpoint accepts for `?expand=`. */
export type ModuleExpand = 'submissionCount' | 'boardNoteCount';
