import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import versionData from '../../../../assets/version.json';

@Component({
  selector: 'app-version',
  imports: [TranslatePipe],
  template: `
    <div class="d-flex align-items-center justify-content-between gap-3">
      <span class="text-muted small">{{ 'VersionLabel' | translate }}</span>
      <span class="fw-semibold small" data-testid="app-version">{{ version }}</span>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppVersionComponent {
  readonly version = versionData.versionNumber;
}
