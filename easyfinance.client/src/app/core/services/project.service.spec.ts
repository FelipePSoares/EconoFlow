import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProjectService } from './project.service';
import { GlobalService } from './global.service';
import { LocalService } from './local.service';
import { UserService } from './user.service';
import { of } from 'rxjs';

describe('ProjectService - access removal request', () => {
  let service: ProjectService;
  let httpMock: HttpTestingController;
  let localServiceMock: { getData: jasmine.Spy; saveData: jasmine.Spy; removeData: jasmine.Spy };

  beforeEach(() => {
    localServiceMock = {
      getData: jasmine.createSpy('getData').and.returnValue(of(undefined)),
      saveData: jasmine.createSpy('saveData').and.returnValue(of(undefined)),
      removeData: jasmine.createSpy('removeData')
    };

    TestBed.configureTestingModule({
      providers: [
        ProjectService,
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: LocalService, useValue: localServiceMock },
        { provide: UserService, useValue: {} },
        { provide: GlobalService, useValue: {} }
      ]
    });

    service = TestBed.inject(ProjectService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should send both the project id and the membership id when removing access', () => {
    // The backend scopes the deletion by project id, so the project id must be part of the
    // request path - otherwise the call becomes a silent no-op.
    service.removeUser('project-1', 'membership-1').subscribe();

    const req = httpMock.expectOne('/api/projects/project-1/access/membership-1');
    expect(req.request.method).toBe('DELETE');

    req.flush(null, { status: 200, statusText: 'OK' });
  });

  describe('setCompany', () => {
    it('should mark a project as company through the dedicated company endpoint', () => {
      let result: unknown;

      service.setCompany('project-1', true).subscribe(project => (result = project));

      const req = httpMock.expectOne('/api/projects/project-1/company');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ isCompany: true });
      req.flush({ id: 'project-1', name: 'Project One', preferredCurrency: 'EUR', isCompany: true });

      expect((result as { isCompany: boolean }).isCompany).toBeTrue();
    });

    it('should send false when leaving company mode', () => {
      service.setCompany('project-1', false).subscribe();

      const req = httpMock.expectOne('/api/projects/project-1/company');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ isCompany: false });
      req.flush({ id: 'project-1', name: 'Project One', preferredCurrency: 'EUR', isCompany: false });
    });

    it('should update the selected project flag so project views refresh immediately', () => {
      service.selectUserProject({
        id: 'membership-1',
        userId: 'user-1',
        project: { id: 'project-1', name: 'Project One', preferredCurrency: 'EUR' },
        role: 'Admin'
      } as never);

      let selectedFlag: boolean | undefined;
      service.selectedUserProject$.subscribe(userProject => {
        selectedFlag = userProject?.project?.isCompany;
      });

      service.setCompany('project-1', true).subscribe();
      const req = httpMock.expectOne('/api/projects/project-1/company');
      req.flush({ id: 'project-1', name: 'Project One', preferredCurrency: 'EUR', isCompany: true });

      expect(selectedFlag).toBeTrue();
      expect(localServiceMock.saveData).toHaveBeenCalled();
    });
  });
});
