using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EasyFinance.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCompanyProjectsAndInvoices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Incomes_ProjectId",
                table: "Incomes");

            migrationBuilder.AddColumn<bool>(
                name: "IsCompany",
                table: "Projects",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "ClientName",
                table: "Incomes",
                type: "character varying(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "DueDate",
                table: "Incomes",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "InvoiceDate",
                table: "Incomes",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsPaid",
                table: "Incomes",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_ProjectId_IsPaid_Date",
                table: "Incomes",
                columns: new[] { "ProjectId", "IsPaid", "Date" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Incomes_ProjectId_IsPaid_Date",
                table: "Incomes");

            migrationBuilder.DropColumn(
                name: "IsCompany",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "ClientName",
                table: "Incomes");

            migrationBuilder.DropColumn(
                name: "DueDate",
                table: "Incomes");

            migrationBuilder.DropColumn(
                name: "InvoiceDate",
                table: "Incomes");

            migrationBuilder.DropColumn(
                name: "IsPaid",
                table: "Incomes");

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_ProjectId",
                table: "Incomes",
                column: "ProjectId");
        }
    }
}
