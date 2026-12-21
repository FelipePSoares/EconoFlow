import fs from 'fs';
import path from 'path';
import en from '../locales/en.json';
import pt from '../locales/pt.json';

type LocaleMap = Record<string, string>;

/**
 * Every translation key the source actually asks for: `t('Key')` and `i18next.t('Key')`.
 *
 * Test files are skipped — a key named in a test is not a key the app renders — and so is
 * anything under a `__tests__` directory.
 */
function referencedKeys(): Set<string> {
  const root = path.join(process.cwd(), 'src');
  const keys = new Set<string>();
  const call = /(?:\bi18next\.t|\bt)\(\s*['"`]([A-Za-z0-9_.]+)['"`]/g;

  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.|\.spec\./.test(entry.name)) continue;

      const source = fs.readFileSync(full, 'utf8');
      for (const match of source.matchAll(call)) keys.add(match[1]);
    }
  };

  walk(root);
  return keys;
}

describe('i18n locale completeness', () => {
  it('en.json contains LabelCategories with a non-empty value', () => {
    expect((en as LocaleMap)['LabelCategories']).toBeTruthy();
  });

  it('pt.json contains LabelCategories with a non-empty value', () => {
    expect((pt as LocaleMap)['LabelCategories']).toBeTruthy();
  });

  it('en.json contains LabelEditExpenseItem', () => {
    expect((en as LocaleMap)['LabelEditExpenseItem']).toBeTruthy();
  });

  it('pt.json contains LabelEditExpenseItem', () => {
    expect((pt as LocaleMap)['LabelEditExpenseItem']).toBeTruthy();
  });

  it('en.json contains LabelDeductible', () => {
    expect((en as LocaleMap)['LabelDeductible']).toBeTruthy();
  });

  it('pt.json contains LabelDeductible', () => {
    expect((pt as LocaleMap)['LabelDeductible']).toBeTruthy();
  });

  it('en.json contains LabelProofAttached', () => {
    expect((en as LocaleMap)['LabelProofAttached']).toBeTruthy();
  });

  it('pt.json contains LabelProofAttached', () => {
    expect((pt as LocaleMap)['LabelProofAttached']).toBeTruthy();
  });

  it('en.json contains LabelOfBudget', () => {
    expect((en as LocaleMap)['LabelOfBudget']).toBeTruthy();
  });

  it('pt.json contains LabelOfBudget', () => {
    expect((pt as LocaleMap)['LabelOfBudget']).toBeTruthy();
  });

  it('en.json contains ErrorGeneric', () => {
    expect((en as LocaleMap)['ErrorGeneric']).toBeTruthy();
  });

  it('pt.json contains ErrorGeneric', () => {
    expect((pt as LocaleMap)['ErrorGeneric']).toBeTruthy();
  });

  it('en.json contains ButtonDismiss', () => {
    expect((en as LocaleMap)['ButtonDismiss']).toBeTruthy();
  });

  it('pt.json contains ButtonDismiss', () => {
    expect((pt as LocaleMap)['ButtonDismiss']).toBeTruthy();
  });

  it('en.json contains LabelSpent', () => {
    expect((en as LocaleMap)['LabelSpent']).toBeTruthy();
  });

  it('pt.json contains LabelSpent', () => {
    expect((pt as LocaleMap)['LabelSpent']).toBeTruthy();
  });

  it('en.json contains LabelBudgetSummary', () => {
    expect((en as LocaleMap)['LabelBudgetSummary']).toBeTruthy();
  });

  it('pt.json contains LabelBudgetSummary', () => {
    expect((pt as LocaleMap)['LabelBudgetSummary']).toBeTruthy();
  });

  it('en.json contains LabelLeft', () => {
    expect((en as LocaleMap)['LabelLeft']).toBeTruthy();
  });

  it('pt.json contains LabelLeft', () => {
    expect((pt as LocaleMap)['LabelLeft']).toBeTruthy();
  });

  it('en.json contains PlaceholderItemWithoutName', () => {
    expect((en as LocaleMap)['PlaceholderItemWithoutName']).toBeTruthy();
  });

  it('pt.json contains PlaceholderItemWithoutName', () => {
    expect((pt as LocaleMap)['PlaceholderItemWithoutName']).toBeTruthy();
  });

  it('en.json contains LabelUndoDelete', () => {
    expect((en as LocaleMap)['LabelUndoDelete']).toBeTruthy();
  });

  it('pt.json contains LabelUndoDelete', () => {
    expect((pt as LocaleMap)['LabelUndoDelete']).toBeTruthy();
  });

  it('en.json contains LabelUndoArchive', () => {
    expect((en as LocaleMap)['LabelUndoArchive']).toBeTruthy();
  });

  it('pt.json contains LabelUndoArchive', () => {
    expect((pt as LocaleMap)['LabelUndoArchive']).toBeTruthy();
  });

  it('en.json contains ButtonUndo', () => {
    expect((en as LocaleMap)['ButtonUndo']).toBeTruthy();
  });

  it('pt.json contains ButtonUndo', () => {
    expect((pt as LocaleMap)['ButtonUndo']).toBeTruthy();
  });

  it('en.json contains ProfileSetupTitle', () => {
    expect((en as LocaleMap)['ProfileSetupTitle']).toBeTruthy();
  });

  it('pt.json contains ProfileSetupTitle', () => {
    expect((pt as LocaleMap)['ProfileSetupTitle']).toBeTruthy();
  });

  it('en.json contains ErrorAutoLoginFailed', () => {
    expect((en as LocaleMap)['ErrorAutoLoginFailed']).toBeTruthy();
  });

  it('pt.json contains ErrorAutoLoginFailed', () => {
    expect((pt as LocaleMap)['ErrorAutoLoginFailed']).toBeTruthy();
  });

  it('en.json contains ProfileSetupSubtitle', () => {
    expect((en as LocaleMap)['ProfileSetupSubtitle']).toBeTruthy();
  });

  it('pt.json contains ProfileSetupSubtitle', () => {
    expect((pt as LocaleMap)['ProfileSetupSubtitle']).toBeTruthy();
  });

  it('en.json contains ErrorProfileUpdateFailed', () => {
    expect((en as LocaleMap)['ErrorProfileUpdateFailed']).toBeTruthy();
  });

  it('pt.json contains ErrorProfileUpdateFailed', () => {
    expect((pt as LocaleMap)['ErrorProfileUpdateFailed']).toBeTruthy();
  });

  it('en.json contains OnboardingSkip', () => {
    expect((en as LocaleMap)['OnboardingSkip']).toBeTruthy();
  });

  it('pt.json contains OnboardingSkip', () => {
    expect((pt as LocaleMap)['OnboardingSkip']).toBeTruthy();
  });

  it('en.json contains EditName', () => {
    expect((en as LocaleMap)['EditName']).toBeTruthy();
  });

  it('pt.json contains EditName', () => {
    expect((pt as LocaleMap)['EditName']).toBeTruthy();
  });

  it('en.json contains VerificationEmailSent', () => {
    expect((en as LocaleMap)['VerificationEmailSent']).toBeTruthy();
  });

  it('pt.json contains VerificationEmailSent', () => {
    expect((pt as LocaleMap)['VerificationEmailSent']).toBeTruthy();
  });

  it('en.json contains ErrorChangePasswordFailed', () => {
    expect((en as LocaleMap)['ErrorChangePasswordFailed']).toBeTruthy();
  });

  it('pt.json contains ErrorChangePasswordFailed', () => {
    expect((pt as LocaleMap)['ErrorChangePasswordFailed']).toBeTruthy();
  });

  it('en.json contains ErrorChangeEmailFailed', () => {
    expect((en as LocaleMap)['ErrorChangeEmailFailed']).toBeTruthy();
  });

  it('pt.json contains ErrorChangeEmailFailed', () => {
    expect((pt as LocaleMap)['ErrorChangeEmailFailed']).toBeTruthy();
  });

  it('en.json contains ErrorNewPasswordSameAsCurrent', () => {
    expect((en as LocaleMap)['ErrorNewPasswordSameAsCurrent']).toBeTruthy();
  });

  it('pt.json contains ErrorNewPasswordSameAsCurrent', () => {
    expect((pt as LocaleMap)['ErrorNewPasswordSameAsCurrent']).toBeTruthy();
  });
});

describe('i18n attachment keys', () => {
  const attachmentKeys = [
    'Attachments',
    'LabelAddAttachment',
    'LabelNoAttachments',
    'AttachmentUploadFailed',
    'AttachmentContentInvalid',
    'AttachmentDeleteFailed',
    'AttachmentOpenFailed',
    'AttachmentFileSizeExceeded',
    'AttachmentInvalidFileType',
    'AttachmentChooseFile',
    'AttachmentTakePhoto',
    'ConfirmDeleteAttachment',
  ];

  attachmentKeys.forEach((key) => {
    it(`en.json contains ${key}`, () => {
      expect((en as LocaleMap)[key]).toBeTruthy();
    });

    it(`pt.json contains ${key}`, () => {
      expect((pt as LocaleMap)[key]).toBeTruthy();
    });
  });
});

describe('i18n notification permission keys (#1053)', () => {
  const permissionKeys = [
    'NotificationsPermissionRationaleTitle',
    'NotificationsPermissionRationaleMessage',
    'NotificationsPermissionAllow',
    'NotificationsPermissionNotNow',
    'NotificationsPermissionDeniedGuidance',
    'NotificationsPermissionOpenSettings',
    'NotificationsActivationChecking',
    'NotificationsActivationChannelTitle',
    'NotificationsActivationChannelGuidance',
    'NotificationsActivationAlertsTitle',
    'NotificationsActivationAlertsGuidance',
    'NotificationsActivationCheckFailedTitle',
    'NotificationsActivationCheckFailedGuidance',
    'NotificationsActivationRegistrationFailedTitle',
    'NotificationsActivationUnavailableTitle',
    'NotificationsActivationSkip',
  ];

  permissionKeys.forEach((key) => {
    it(`en.json contains ${key}`, () => {
      expect((en as LocaleMap)[key]).toBeTruthy();
    });

    it(`pt.json contains ${key}`, () => {
      expect((pt as LocaleMap)[key]).toBeTruthy();
    });
  });
});

describe('i18n refund keys (#699)', () => {
  const refundKeys = [
    'LabelRefunds',
    'LabelAddRefund',
    'LabelEditRefund',
    'LabelNoRefunds',
    'LabelRefunded',
    'LabelRefundSummarySingle',
    'LabelRefundSummaryPlural',
    'LabelRefundKind',
    'LabelRefundRemaining',
    'ValidationRefundAmountPositive',
    'ValidationRefundExceedsRemaining',
    'ValidationRefundNameMaxLength',
    'ValidationRefundDateBeforeExpense',
    'ValidationRefundDateInFuture',
  ];

  refundKeys.forEach((key) => {
    it(`en.json contains ${key}`, () => {
      expect((en as LocaleMap)[key]).toBeTruthy();
    });

    it(`pt.json contains ${key}`, () => {
      expect((pt as LocaleMap)[key]).toBeTruthy();
    });
  });
});

describe('i18n catalogue parity', () => {
  // The per-key lists above only cover the keys someone remembered to add. A key that is
  // missing from one language renders as the raw key for those users, and no build fails,
  // so the two catalogues are compared as sets instead.
  it('pt.json defines every key that en.json defines', () => {
    const missing = Object.keys(en as LocaleMap).filter(
      (key) => !(key in (pt as LocaleMap))
    );

    expect(missing).toEqual([]);
  });

  it('en.json defines every key that pt.json defines', () => {
    const missing = Object.keys(pt as LocaleMap).filter(
      (key) => !(key in (en as LocaleMap))
    );

    expect(missing).toEqual([]);
  });

  // A key present in both catalogues but empty in one still renders as nothing for those
  // users, so parity has to cover values as well as names.
  it('every key has a non-empty value in both catalogues', () => {
    const blankInEnglish = Object.keys(en as LocaleMap).filter(
      (key) => String((en as LocaleMap)[key] ?? '').trim().length === 0
    );
    const blankInPortuguese = Object.keys(pt as LocaleMap).filter(
      (key) => String((pt as LocaleMap)[key] ?? '').trim().length === 0
    );

    expect(blankInEnglish).toEqual([]);
    expect(blankInPortuguese).toEqual([]);
  });

  // Comparing the two catalogues with each other is not enough: a key missing from *both*
  // is perfectly "in parity", and i18next then renders the raw key as the user-visible
  // label. `BiometricSkipToPin` did exactly that — the biometric offer showed the button
  // text "BiometricSkipToPin" in every language, and the suite above could not see it.
  it('every key the source asks for is defined in en.json', () => {
    const missing = [...referencedKeys()].filter((key) => !(key in (en as LocaleMap)));

    expect(missing).toEqual([]);
  });

  it('every key the source asks for is defined in pt.json', () => {
    const missing = [...referencedKeys()].filter((key) => !(key in (pt as LocaleMap)));

    expect(missing).toEqual([]);
  });
});

describe('i18n company projects and invoices keys', () => {
  const companyKeys = [
    'LabelCompanyProject',
    'LabelPersonalProject',
    'FieldProjectType',
    'CompanyProjectHint',
    'ProjectSettings',
    'CompanySettingsDescription',
    'CompanySettingsViewerReadOnly',
    'ErrorProjectNotFound',
    'AccessibilityBack',
    'AccessibilityProjectSettings',
    'CompanyInvoices',
    'CompanyInvoicesAwaitingTitle',
    'CompanyInvoicesPaidTitle',
    'CompanyInvoicesOnlyForCompany',
    'LabelNoAwaitingInvoices',
    'LabelNoPaidInvoices',
    'ButtonNewCompanyInvoice',
    'CompanyInvoicesCount',
    'CompanyInvoicesUnpaidCount',
    'CompanyInvoicesPaidCount',
    'CompanyInvoicesOutstanding',
    'CompanyInvoiceStatusUnpaid',
    'CompanyInvoiceStatusOverdue',
    'CompanyInvoiceStatusPaid',
    'CompanyInvoiceDueDate',
    'CompanyInvoiceInvoiceDate',
    'CompanyInvoiceReceivedDate',
    'CompanyInvoiceClient',
    'CompanyInvoiceNoClient',
    'CompanyInvoiceNoDueDate',
    'CompanyInvoice',
    'CompanyInvoiceAmount',
    'LabelEditCompanyInvoice',
    'LabelAddCompanyInvoice',
    'LabelDeleteCompanyInvoice',
    'ButtonMarkAsPaid',
    'ButtonReversePayment',
    'CompanyInvoiceReverseConfirmTitle',
    'CompanyInvoiceReverseConfirmMessage',
    'CompanyInvoiceDeleteConfirmTitle',
    'CompanyInvoiceDeleteConfirmMessage',
    'CompanyInvoicePaidImmutableHint',
    'CompanyInvoiceFormHint',
    'FieldClientName',
    'FieldInvoiceDate',
    'FieldDueDate',
    'ValidationInvoiceAmountPositive',
    'ValidationInvoiceClientMaxLength',
    'ValidationInvoiceDateInFuture',
    'ValidationInvoiceDueBeforeInvoice',
    'ButtonClearDueDate',
    'ButtonSetDueDate',
    'CompanySummaryTitle',
    'CompanySummaryOutstanding',
    'CompanySummaryOverdue',
    'CompanySummaryAverage',
    'CompanySummaryDays',
    'CompanySummaryNoPaidInvoices',
    'CompanySummaryPaidSample',
    'CompanySummaryUnpaidCount',
    'CompanySummaryOverdueCount',
  ];

  companyKeys.forEach((key) => {
    it(`en.json contains ${key}`, () => {
      expect((en as LocaleMap)[key]).toBeTruthy();
    });

    it(`pt.json contains ${key}`, () => {
      expect((pt as LocaleMap)[key]).toBeTruthy();
    });
  });
});
