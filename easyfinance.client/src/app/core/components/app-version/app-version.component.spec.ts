import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import versionData from '../../../../assets/version.json';
import { AppVersionComponent } from './app-version.component';

describe('AppVersionComponent', () => {
  let fixture: ComponentFixture<AppVersionComponent>;
  let component: AppVersionComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppVersionComponent],
      providers: [...provideTranslateService()]
    }).compileComponents();

    fixture = TestBed.createComponent(AppVersionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders the generated platform version', () => {
    expect(component.version).toBe(versionData.versionNumber);
    expect(fixture.nativeElement.textContent).toContain(versionData.versionNumber);
  });
});
