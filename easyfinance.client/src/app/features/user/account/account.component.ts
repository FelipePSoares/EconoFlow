import { Component, inject, OnDestroy, OnInit, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, distinctUntilChanged, Observable, Subscription } from 'rxjs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatOptionModule } from '@angular/material/core';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { TranslateService, TranslateDirective, TranslatePipe } from '@ngx-translate/core';
import { UserService } from '../../../core/services/user.service';
import { DeleteUser, User } from '../../../core/models/user';

import { ApiErrorResponse } from '../../../core/models/error';
import { ErrorMessageService } from '../../../core/services/error-message.service';
import { ConfirmDialogComponent } from '../../../core/components/confirm-dialog/confirm-dialog.component';
import { SnackbarComponent } from '../../../core/components/snackbar/snackbar.component';
import { MatDialog } from '@angular/material/dialog';
import { compare } from 'fast-json-patch';
import { GlobalService } from '../../../core/services/global.service';
import { WebPushService } from '../../../core/services/web-push.service';
import { PrivacyModeService } from '../../../core/services/privacy-mode.service';
import { AppVersionComponent } from '../../../core/components/app-version/app-version.component';

@Component({
  selector: 'app-account',
  imports: [
    FormsModule,
    AsyncPipe,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSelectModule,
    MatOptionModule,
    MatSlideToggleModule,
    TranslateDirective,
    TranslatePipe,
    AppVersionComponent
  ],
  templateUrl: './account.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './account.component.css'
})
export class AccountComponent implements OnInit, OnDestroy {
  private userService = inject(UserService);
  private router = inject(Router);
  private errorMessageService = inject(ErrorMessageService);
  private snackbar = inject(SnackbarComponent);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private globalService = inject(GlobalService);
  private webPushService = inject(WebPushService);
  private privacyModeService = inject(PrivacyModeService);

  // Private Properties
  private deleteToken!: string;
  private userSub!: Subscription;
  private sub!: Subscription;
  private sub2!: Subscription;

  // ViewChild
  @ViewChild(ConfirmDialogComponent) ConfirmDialog!: ConfirmDialogComponent;

  // Observables & Forms
  user$: Observable<User>;
  privacyModeEnabled$ = this.privacyModeService.isEnabled$;
  userForm!: FormGroup;
  notificationForm!: FormGroup;

  // User & Validation State
  editingUser!: User;
  supportedLanguages = this.globalService.supportedLanguages;

  // Error Handling
  httpErrors = false;
  errors!: Record<string, string[]>;

  constructor() {
    this.user$ = this.userService.loggedUser$;
  }

  ngOnInit(): void {
    this.reset();
  }

  /** User Form Initialization **/
  reset() {
    this.userSub = this.user$.subscribe(user => {
      this.editingUser = user;

      if (!this.userForm || !this.notificationForm) {
        this.initializeForms(user);
        return;
      }

      this.syncFormsFromUser(user);
    });
  }

  private initializeForms(user: User): void {
    this.userForm = new FormGroup({
      firstName: new FormControl(user.firstName, [Validators.required, Validators.maxLength(100)]),
      lastName: new FormControl(user.lastName, [Validators.required, Validators.maxLength(100)]),
      languageCode: new FormControl(user.languageCode, [Validators.required])
    });

    this.sub = this.userForm.valueChanges
      .pipe(
        debounceTime(800),
        distinctUntilChanged()
      )
      .subscribe(() => {
        this.saveGeneralInfo();
      });

    this.notificationForm = new FormGroup({
      isEmailNotificationChecked: new FormControl(user.notificationChannels?.some(n => n == "Email")),
      isPushNotificationChecked: new FormControl(user.notificationChannels?.some(n => n == "Push"))
    });

    this.sub2 = this.notificationForm.valueChanges
      .pipe(
        distinctUntilChanged()
      )
      .subscribe(change => {
        this.saveNotificationPreferences(change);
      });
  }

  private syncFormsFromUser(user: User): void {
    if (!this.userForm.dirty) {
      this.userForm.patchValue({
        firstName: user.firstName,
        lastName: user.lastName,
        languageCode: user.languageCode
      }, { emitEvent: false });
    }

    if (!this.notificationForm.dirty) {
      this.notificationForm.patchValue({
        isEmailNotificationChecked: user.notificationChannels?.some(n => n == "Email"),
        isPushNotificationChecked: user.notificationChannels?.some(n => n == "Push")
      }, { emitEvent: false });
    }
  }

  /** Deletion Handling **/
  openDeleteDialog(): void {
    this.userService.deleteUser().subscribe({
      next: (response: DeleteUser) => {
        if (response?.confirmationToken) {
          this.deleteToken = response.confirmationToken;
          this.dialog.open(ConfirmDialogComponent, {
            data: { title: 'ConfirmDeletion', message: response.confirmationMessage, action: 'ButtonDelete' },
          }).afterClosed().subscribe((result) => {
            if (result && this.deleteToken) {
              this.userService.deleteUser(this.deleteToken).subscribe({
                next: () => {
                  this.userService.removeUserInfo();
                  this.router.navigate(['/']);
                },
              });
            }
          });
        }
      },
      error: () => {
        this.snackbar.openErrorSnackbar('FailToDeleteAccount');
      }
    });
  }

  /** Getters for Form Controls **/
  get firstName() { return this.userForm.get('firstName'); }
  get lastName() { return this.userForm.get('lastName'); }
  get languageCode() { return this.userForm.get('languageCode'); }

  /** Getters for Form Controls **/
  saveGeneralInfo(): void {
    if (this.userForm.valid) {
      const oldUser = ({
        firstName: this.editingUser.firstName,
        lastName: this.editingUser.lastName,
        languageCode: this.editingUser.languageCode
      });

      const { firstName, lastName, languageCode } = this.userForm.value;

      const newUser = ({
        firstName,
        lastName,
        languageCode
      });

      const patch = compare(oldUser, newUser);
      if (!patch.length)
        return;

      this.userService.update(patch).subscribe({
        next: (response: User) => {
          this.editingUser = response;
          this.userForm.markAsPristine();
          this.syncFormsFromUser(response);
        },
        error: (response: ApiErrorResponse) => {
          this.httpErrors = true;
          this.errors = response.errors;

          this.errorMessageService.setFormErrors(this.userForm, this.errors);

          if (this.errors['general']) {
            this.snackbar.openErrorSnackbar(this.translateService.instant('GenericError'));
          }
        }
      });
    }
  }

  saveNotificationPreferences(value: { isEmailNotificationChecked: boolean, isPushNotificationChecked: boolean }): void {
    const oldUser = ({
      notificationChannels: this.editingUser.notificationChannels.join(',')
    });

    const notificationChannels = [
      ...(value.isEmailNotificationChecked ? ["Email"] : []),
      ...(value.isPushNotificationChecked ? ["Push"] : []),
    ].join(',');

    const newUser = ({
      ...(notificationChannels && notificationChannels.length > 0 && {
        notificationChannels
      })
    });

    const patch = compare(oldUser, newUser);
    if (!patch.length)
      return;

    this.userService.update(patch).subscribe({
      next: (response: User) => {
        this.editingUser = response;
        this.notificationForm.markAsPristine();
        this.syncFormsFromUser(response);

        if (value.isPushNotificationChecked)
          void this.webPushService.initializeForCurrentUserFromUserAction();
      },
      error: (response: ApiErrorResponse) => {
        this.httpErrors = true;
        this.errors = response.errors;

        this.errorMessageService.setFormErrors(this.userForm, this.errors);

        if (this.errors['general']) {
          this.snackbar.openErrorSnackbar(this.translateService.instant('GenericError'));
        }
      }
    });
  }

  /** Error Handling **/
  getFormFieldErrors(form: FormGroup, fieldName: string): string[] {
    return this.errorMessageService.getFormFieldErrors(form, fieldName);
  }

  onPrivacyModeChange(event: MatSlideToggleChange): void {
    this.privacyModeService.setEnabled(event.checked);
  }

  ngOnDestroy() {
    this.userSub.unsubscribe();
    this.sub.unsubscribe();
    this.sub2.unsubscribe();
  }
}
