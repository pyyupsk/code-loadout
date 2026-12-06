import type { resolveProject } from '@/project/resolve';

export function formatExplanation(project: ReturnType<typeof resolveProject>) {
  const lines = [
    `Project: ${project.folder}`,
    `Source: ${project.source}`,
    `Base source: ${project.baseSource}`,
    '',
    `Base extensions (${project.baseExtensions.length}):`,
    ...project.baseExtensions.map((id) => `  ${id}`),
    '',
    `Project groups: ${project.groups.join(', ') || 'none'}`,
  ];

  if (project.projectExtensions.length > 0) {
    lines.push(
      `Project extensions (${project.projectExtensions.length}):`,
      ...project.projectExtensions.map((id) => `  ${id}`),
    );
  }

  return lines.join('\n');
}
