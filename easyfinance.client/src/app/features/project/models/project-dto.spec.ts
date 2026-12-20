import { Project } from 'src/app/core/models/project';
import { ProjectDto } from './project-dto';

describe('ProjectDto', () => {
  function makeProject(overrides: Partial<Project> = {}): Project {
    return {
      id: 'project-1',
      name: 'Project One',
      preferredCurrency: 'EUR',
      ...overrides
    };
  }

  it('should keep existing projects personal when the company flag is absent', () => {
    const dto = ProjectDto.fromProject(makeProject());

    expect(dto.isCompany).toBeFalse();
  });

  it('should map the company flag from the project response', () => {
    const dto = ProjectDto.fromProject(makeProject({ isCompany: true }));

    expect(dto.isCompany).toBeTrue();
  });

  it('should map a list of projects including the company flag', () => {
    const dtos = ProjectDto.fromProjects([
      makeProject(),
      makeProject({ id: 'project-2', isCompany: true })
    ]);

    expect(dtos.map(project => project.isCompany)).toEqual([false, true]);
  });
});
