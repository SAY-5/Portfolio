type ProjectLinks = {
  name: string;
  demoUrl?: string | null;
  sourceVisibility?: 'public' | 'private';
};

export function getProjectDemoUrl(project: ProjectLinks): string | null {
  if (project.demoUrl !== undefined) return project.demoUrl;
  if (project.sourceVisibility === 'private') return null;
  return `https://showcases-lime.vercel.app/${project.name}`;
}

export function getProjectSourceUrl(project: ProjectLinks): string | null {
  return project.sourceVisibility === 'private'
    ? null
    : `https://github.com/SAY-5/${project.name}`;
}
