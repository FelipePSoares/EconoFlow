using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EasyFinance.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddExpenseItemRefunds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ExpenseItemId",
                table: "Refunds",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "WasDeletedWithItem",
                table: "Refunds",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql(
                """
                DO $$
                DECLARE
                    expense_record RECORD;
                    refund_record RECORD;
                    item_record RECORD;
                    remaining numeric(18,2);
                    allocation numeric(18,2);
                    is_first_part boolean;
                BEGIN
                    FOR expense_record IN
                        SELECT DISTINCT e."Id"
                        FROM "Expenses" e
                        JOIN "ExpenseItems" i ON i."ExpenseId" = e."Id" AND NOT i."IsDeleted"
                        WHERE EXISTS (
                            SELECT 1
                            FROM "Refunds" r
                            WHERE r."ExpenseId" = e."Id" AND r."ExpenseItemId" IS NULL
                        )
                        ORDER BY e."Id"
                    LOOP
                        -- Active refunds consume the remaining active capacity of the items.
                        FOR refund_record IN
                            SELECT r.*
                            FROM "Refunds" r
                            WHERE r."ExpenseId" = expense_record."Id"
                                AND r."ExpenseItemId" IS NULL
                                AND NOT r."IsDeleted"
                            ORDER BY r."Date", r."CreatedDate", r."Id"
                        LOOP
                            remaining := refund_record."Amount";
                            is_first_part := true;

                            SELECT capacity."Id"
                            INTO item_record
                            FROM (
                                SELECT i."Id", i."Date", i."CreatedDate",
                                    i."Amount" - COALESCE((
                                        SELECT SUM(other."Amount")
                                        FROM "Refunds" other
                                        WHERE other."ExpenseItemId" = i."Id" AND NOT other."IsDeleted"
                                    ), 0) AS available
                                FROM "ExpenseItems" i
                                WHERE i."ExpenseId" = expense_record."Id" AND NOT i."IsDeleted"
                            ) capacity
                            WHERE capacity.available >= remaining
                            ORDER BY capacity."Date", capacity."CreatedDate", capacity."Id"
                            LIMIT 1;

                            IF FOUND THEN
                                UPDATE "Refunds"
                                SET "ExpenseItemId" = item_record."Id"
                                WHERE "Id" = refund_record."Id";
                                remaining := 0;
                            ELSE
                                FOR item_record IN
                                    SELECT capacity."Id", capacity.available
                                    FROM (
                                        SELECT i."Id", i."Date", i."CreatedDate",
                                            i."Amount" - COALESCE((
                                                SELECT SUM(other."Amount")
                                                FROM "Refunds" other
                                                WHERE other."ExpenseItemId" = i."Id" AND NOT other."IsDeleted"
                                            ), 0) AS available
                                        FROM "ExpenseItems" i
                                        WHERE i."ExpenseId" = expense_record."Id" AND NOT i."IsDeleted"
                                    ) capacity
                                    WHERE capacity.available > 0
                                    ORDER BY capacity."Date", capacity."CreatedDate", capacity."Id"
                                LOOP
                                    EXIT WHEN remaining <= 0;
                                    allocation := LEAST(remaining, item_record.available);

                                    IF is_first_part THEN
                                        UPDATE "Refunds"
                                        SET "ExpenseItemId" = item_record."Id", "Amount" = allocation
                                        WHERE "Id" = refund_record."Id";
                                        is_first_part := false;
                                    ELSE
                                        INSERT INTO "Refunds" (
                                            "Id", "ExpenseId", "ExpenseItemId", "IsDeleted",
                                            "CreatedDate", "ModifiedAt", "Name", "Date", "Amount",
                                            "CreatorName", "CreatedById", "WasDeletedWithItem")
                                        VALUES (
                                            gen_random_uuid(), refund_record."ExpenseId", item_record."Id", false,
                                            refund_record."CreatedDate", refund_record."ModifiedAt", refund_record."Name",
                                            refund_record."Date", allocation, refund_record."CreatorName",
                                            refund_record."CreatedById", false);
                                    END IF;

                                    remaining := remaining - allocation;
                                END LOOP;

                                IF remaining > 0 THEN
                                    -- Corrupt legacy totals must still be preserved. Keep the excess on the
                                    -- largest item so no direct refund is left on an itemised expense.
                                    SELECT i."Id" INTO item_record
                                    FROM "ExpenseItems" i
                                    WHERE i."ExpenseId" = expense_record."Id" AND NOT i."IsDeleted"
                                    ORDER BY i."Amount" DESC, i."Date", i."CreatedDate", i."Id"
                                    LIMIT 1;

                                    IF is_first_part THEN
                                        UPDATE "Refunds"
                                        SET "ExpenseItemId" = item_record."Id", "Amount" = remaining
                                        WHERE "Id" = refund_record."Id";
                                    ELSE
                                        INSERT INTO "Refunds" (
                                            "Id", "ExpenseId", "ExpenseItemId", "IsDeleted",
                                            "CreatedDate", "ModifiedAt", "Name", "Date", "Amount",
                                            "CreatorName", "CreatedById", "WasDeletedWithItem")
                                        VALUES (
                                            gen_random_uuid(), refund_record."ExpenseId", item_record."Id", false,
                                            refund_record."CreatedDate", refund_record."ModifiedAt", refund_record."Name",
                                            refund_record."Date", remaining, refund_record."CreatorName",
                                            refund_record."CreatedById", false);
                                    END IF;
                                END IF;
                            END IF;
                        END LOOP;

                        -- Deleted refunds contribute nothing until restored. Attach them to item capacity
                        -- without consuming the capacity held by active refunds.
                        FOR refund_record IN
                            SELECT r.*
                            FROM "Refunds" r
                            WHERE r."ExpenseId" = expense_record."Id"
                                AND r."ExpenseItemId" IS NULL
                                AND r."IsDeleted"
                            ORDER BY r."Date", r."CreatedDate", r."Id"
                        LOOP
                            remaining := refund_record."Amount";
                            is_first_part := true;

                            SELECT i."Id"
                            INTO item_record
                            FROM "ExpenseItems" i
                            WHERE i."ExpenseId" = expense_record."Id"
                                AND NOT i."IsDeleted"
                                AND i."Amount" >= remaining
                            ORDER BY i."Date", i."CreatedDate", i."Id"
                            LIMIT 1;

                            IF FOUND THEN
                                UPDATE "Refunds"
                                SET "ExpenseItemId" = item_record."Id"
                                WHERE "Id" = refund_record."Id";
                                remaining := 0;
                            ELSE
                                FOR item_record IN
                                    SELECT i."Id", i."Amount"
                                    FROM "ExpenseItems" i
                                    WHERE i."ExpenseId" = expense_record."Id"
                                        AND NOT i."IsDeleted"
                                        AND i."Amount" > 0
                                    ORDER BY i."Date", i."CreatedDate", i."Id"
                                LOOP
                                    EXIT WHEN remaining <= 0;
                                    allocation := LEAST(remaining, item_record."Amount");

                                    IF is_first_part THEN
                                        UPDATE "Refunds"
                                        SET "ExpenseItemId" = item_record."Id", "Amount" = allocation
                                        WHERE "Id" = refund_record."Id";
                                        is_first_part := false;
                                    ELSE
                                        INSERT INTO "Refunds" (
                                            "Id", "ExpenseId", "ExpenseItemId", "IsDeleted",
                                            "CreatedDate", "ModifiedAt", "Name", "Date", "Amount",
                                            "CreatorName", "CreatedById", "WasDeletedWithItem")
                                        VALUES (
                                            gen_random_uuid(), refund_record."ExpenseId", item_record."Id", true,
                                            refund_record."CreatedDate", refund_record."ModifiedAt", refund_record."Name",
                                            refund_record."Date", allocation, refund_record."CreatorName",
                                            refund_record."CreatedById", false);
                                    END IF;

                                    remaining := remaining - allocation;
                                END LOOP;

                                IF remaining > 0 THEN
                                    SELECT i."Id" INTO item_record
                                    FROM "ExpenseItems" i
                                    WHERE i."ExpenseId" = expense_record."Id" AND NOT i."IsDeleted"
                                    ORDER BY i."Amount" DESC, i."Date", i."CreatedDate", i."Id"
                                    LIMIT 1;

                                    IF is_first_part THEN
                                        UPDATE "Refunds"
                                        SET "ExpenseItemId" = item_record."Id", "Amount" = remaining
                                        WHERE "Id" = refund_record."Id";
                                    ELSE
                                        INSERT INTO "Refunds" (
                                            "Id", "ExpenseId", "ExpenseItemId", "IsDeleted",
                                            "CreatedDate", "ModifiedAt", "Name", "Date", "Amount",
                                            "CreatorName", "CreatedById", "WasDeletedWithItem")
                                        VALUES (
                                            gen_random_uuid(), refund_record."ExpenseId", item_record."Id", true,
                                            refund_record."CreatedDate", refund_record."ModifiedAt", refund_record."Name",
                                            refund_record."Date", remaining, refund_record."CreatorName",
                                            refund_record."CreatedById", false);
                                    END IF;
                                END IF;
                            END IF;
                        END LOOP;
                    END LOOP;
                END
                $$;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_Refunds_ExpenseItemId",
                table: "Refunds",
                column: "ExpenseItemId");

            migrationBuilder.AddForeignKey(
                name: "FK_Refunds_ExpenseItems_ExpenseItemId",
                table: "Refunds",
                column: "ExpenseItemId",
                principalTable: "ExpenseItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Backfilled split parts are deliberately left intact. Merging them would
            // lose the original split boundaries; without the item column they simply
            // become direct refunds again and their total is unchanged.
            migrationBuilder.DropForeignKey(
                name: "FK_Refunds_ExpenseItems_ExpenseItemId",
                table: "Refunds");

            migrationBuilder.DropIndex(
                name: "IX_Refunds_ExpenseItemId",
                table: "Refunds");

            migrationBuilder.DropColumn(
                name: "ExpenseItemId",
                table: "Refunds");

            migrationBuilder.DropColumn(
                name: "WasDeletedWithItem",
                table: "Refunds");
        }
    }
}
