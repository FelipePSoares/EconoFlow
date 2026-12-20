import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NoopAnimationsModule, provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideTranslateService } from '@ngx-translate/core';
import { MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AddEditProjectComponent } from './add-edit-project.component';
import { ProjectService } from '../../../core/services/project.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { ErrorMessageService } from '../../../core/services/error-message.service';
import { GlobalService } from '../../../core/services/global.service';
import { Project } from '../../../core/models/project';
import { UserProject } from '../../../core/models/user-project';
import { ProjectTaxYearSettings } from '../../../core/models/project-tax-year-settings';
import { ProjectDto } from '../models/project-dto';

describe('AddEditProjectComponent - months locale', () => {
  let fixture: ComponentFixture<AddEditProjectComponent>;
  let component: AddEditProjectComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        AddEditProjectComponent,
        NoopAnimationsModule
      ],
      providers: [
        {
          provide: GlobalService,
          useValue: { currentLanguage: 'pt' }
        },
        {
          provide: MatDialogRef,
          useValue: { close: jasmine.createSpy('close'), afterClosed: () => of(null) }
        },
        {
          provide: ProjectService,
          useValue: {
            getEditingProject: () => new ProjectDto(),
            setEditingProject: jasmine.createSpy('setEditingProject'),
            upsertTaxYearSettings: jasmine.createSpy('upsertTaxYearSettings').and.returnValue(of({}))
          }
        },
        {
          provide: CurrencyService,
          useValue: { getAvailableCurrencies: () => [] }
        },
        {
          provide: Router,
          useValue: { navigate: jasmine.createSpy('navigate') }
        },
        {
          provide: ErrorMessageService,
          useValue: {}
        },
        ...provideTranslateService()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AddEditProjectComponent);
    component = fixture.componentInstance;
  });

  it('should use GlobalService language for month labels', () => {
    const expectedJanuary = new Date(2001, 0, 1).toLocaleString('pt', { month: 'long' });
    expect(component.months[0].label).toBe(expectedJanuary);
  });

  it('should generate 12 months', () => {
    expect(component.months.length).toBe(12);
  });

  it('should assign correct month values 1-12', () => {
    for (let i = 0; i < 12; i++) {
      expect(component.months[i].value).toBe(i + 1);
    }
  });
});

describe('AddEditProjectComponent - company mode', () => {
  let fixture: ComponentFixture<AddEditProjectComponent>;
  let component: AddEditProjectComponent;
  let projectService: jasmine.SpyObj<ProjectService>;
  let router: jasmine.SpyObj<Router>;
  let callOrder: string[];

  function makeProject(overrides: Partial<ProjectDto> = {}): ProjectDto {
    const project = new ProjectDto();
    project.id = 'project-1';
    project.name = 'Project One';
    project.preferredCurrency = 'EUR';
    project.isCompany = false;
    return Object.assign(project, overrides);
  }

  async function setup(project: ProjectDto): Promise<void> {
    callOrder = [];
    projectService = jasmine.createSpyObj<ProjectService>('ProjectService', [
      'getEditingProject',
      'setEditingProject',
      'addProject',
      'updateProject',
      'setCompany',
      'upsertTaxYearSettings',
      'selectUserProject'
    ]);

    projectService.getEditingProject.and.returnValue(project);
    projectService.updateProject.and.callFake((id: string) =>
      of({ id, name: project.name, preferredCurrency: project.preferredCurrency, isCompany: !!project.isCompany } as Project));
    projectService.setCompany.and.callFake((id: string, isCompany: boolean) => {
      callOrder.push('setCompany');
      return of({ id, name: project.name ?? 'Project One', preferredCurrency: project.preferredCurrency ?? 'EUR', isCompany } as Project);
    });
    projectService.addProject.and.callFake(() => {
      callOrder.push('addProject');
      return of(new HttpResponse({
        body: {
          id: 'membership-1',
          userId: 'user-1',
          project: {
            id: 'new-project',
            name: project.name,
            preferredCurrency: project.preferredCurrency,
            isCompany: false
          },
          role: 'Admin',
          accepted: true
        } as UserProject,
        status: 201
      }));
    });
    projectService.upsertTaxYearSettings.and.returnValue(of({ taxYearType: 'CalendarYear' } as ProjectTaxYearSettings));

    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close', 'afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(null));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [AddEditProjectComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: ProjectService, useValue: projectService },
        { provide: CurrencyService, useValue: { getAvailableCurrencies: () => ['EUR'] } },
        { provide: Router, useValue: router },
        { provide: GlobalService, useValue: { currentLanguage: 'en' } },
        ...provideTranslateService()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AddEditProjectComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('should render the company toggle initialized from an existing project', async () => {
    await setup(makeProject({ isCompany: true }));

    expect(component.projectForm.get('isCompany')?.value).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="project-company-checkbox"]')).not.toBeNull();
  });

  it('should default the company toggle to off for a new project', async () => {
    await setup(new ProjectDto());

    expect(component.projectForm.get('isCompany')?.value).toBeFalse();
  });

  it('should not add the company flag to the generic project request when creating', async () => {
    const project = new ProjectDto();
    await setup(project);
    spyOn(component, 'celebrate');

    component.projectForm.patchValue({ name: 'Personal project', preferredCurrency: 'EUR', isCompany: false });
    await component.saveProject();

    expect(projectService.addProject).toHaveBeenCalledTimes(1);
    const sent = projectService.addProject.calls.mostRecent().args[0] as unknown as Record<string, unknown>;
    expect(sent['isCompany']).toBeUndefined();
    expect(projectService.setCompany).not.toHaveBeenCalled();
  });

  it('should mark a newly created project as company through the dedicated company endpoint', async () => {
    await setup(new ProjectDto());
    spyOn(component, 'celebrate');

    component.projectForm.patchValue({ name: 'Company project', preferredCurrency: 'EUR', isCompany: true });
    await component.saveProject();

    expect(projectService.addProject).toHaveBeenCalledTimes(1);
    expect(projectService.setCompany).toHaveBeenCalledWith('new-project', true);
    expect(callOrder).toEqual(['addProject', 'setCompany']);

    const selected = projectService.selectUserProject.calls.mostRecent().args[0] as unknown as { project: { isCompany: boolean } };
    expect(selected.project.isCompany).toBeTrue();
    expect(router.navigate).toHaveBeenCalledWith([{ outlets: { modal: ['projects', 'new-project', 'smart-setup'] } }]);
  });

  it('should mark an existing personal project as company from settings', async () => {
    await setup(makeProject({ id: 'project-1', isCompany: false }));

    component.projectForm.patchValue({ isCompany: true });
    await component.saveProject();

    expect(projectService.setCompany).toHaveBeenCalledWith('project-1', true);
    expect(component.editingProject.isCompany).toBeTrue();
    expect(router.navigate).toHaveBeenCalledWith([{ outlets: { modal: null } }]);
  });

  it('should switch an existing company project back to personal through the dedicated endpoint', async () => {
    await setup(makeProject({ id: 'project-1', isCompany: true }));

    component.projectForm.patchValue({ isCompany: false });
    await component.saveProject();

    expect(projectService.setCompany).toHaveBeenCalledWith('project-1', false);
    expect(component.editingProject.isCompany).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith([{ outlets: { modal: null } }]);
  });

  it('should show the backend business error clearly when leaving company mode is refused', async () => {
    await setup(makeProject({ id: 'project-1', isCompany: true }));
    const message = 'A personal project cannot have unpaid invoices. Mark the project as company first.';
    projectService.setCompany.and.returnValue(throwError(() => ({ errors: { Incomes: [message] } })));

    component.projectForm.patchValue({ isCompany: false });
    await component.saveProject();
    fixture.detectChanges();

    expect(component.httpErrors).toBeTrue();
    expect(component.getGeneralErrors()).toContain(message);
    expect(component.editingProject.isCompany).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="project-form-general-errors"]')?.textContent)
      .toContain(message);
    expect(router.navigate).not.toHaveBeenCalledWith([{ outlets: { modal: null } }]);
  });

  it('should also show a company-toggle field error returned by the backend', async () => {
    await setup(makeProject({ id: 'project-1', isCompany: true }));
    const message = 'A personal project cannot have unpaid invoices.';
    projectService.setCompany.and.returnValue(throwError(() => ({ errors: { isCompany: [message] } })));

    component.projectForm.patchValue({ isCompany: false });
    await component.saveProject();
    fixture.detectChanges();

    expect(component.httpErrors).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="company-project-field-error"]')?.textContent)
      .toContain(message);
    expect(component.editingProject.isCompany).toBeTrue();
  });
});
