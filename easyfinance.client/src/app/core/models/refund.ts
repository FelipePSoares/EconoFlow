export class Refund {
  id!: string;
  name!: string;
  date!: Date;
  amount!: number;
  expenseItemId?: string | null;
}
