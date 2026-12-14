import type { LearningConcept } from '../../types/learning';
import { computeLearningCoverageManifest } from './auditRegistry.ts';
import { LEARNING_LESSONS_PART_1 } from './lessonsPart1.ts';
import { LEARNING_LESSONS_PART_2 } from './lessonsPart2.ts';
import { LEARNING_LESSONS_PART_3 } from './lessonsPart3.ts';
import { LEARNING_LESSONS_PART_4 } from './lessonsPart4.ts';

export { LEARNING_CATEGORIES, LEARNING_PATHS } from './categories.ts';
export { DISCOVERED_CONCEPT_REGISTRY } from './auditRegistry.ts';

export const COMPLETED_LEARNING_CONCEPTS: LearningConcept[] = [
  ...LEARNING_LESSONS_PART_1,
  ...LEARNING_LESSONS_PART_2,
  ...LEARNING_LESSONS_PART_3,
  ...LEARNING_LESSONS_PART_4,
];

export const LEARNING_COVERAGE_MANIFEST = computeLearningCoverageManifest(
  COMPLETED_LEARNING_CONCEPTS
);
