import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslateDirective, TranslatePipe } from '@ngx-translate/core';
import { CompanyInvoiceSummary } from '../../../../core/models/company-invoice';
import { CurrencyFormatPipe } from '../../../../core/utils/pipes/currency-format.pipe';

@Component({
  selector: 'app-company-summary-card',
  imports: [
    CommonModule,
    CurrencyFormatPipe,
    TranslateDirective,
    TranslatePipe
  ],
  templateUrl: './company-summary-card.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './company-summary-card.component.css'
})
export class CompanySummaryCardComponent {
  @Input({ required: true })
  summary!: CompanyInvoiceSummary;

  get hasAveragePaymentDays(): boolean {
    return this.summary.averagePaymentDays !== null && this.summary.averagePaymentDays !== undefined;
  }
}
