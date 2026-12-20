using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.AccessControl;
using FpsSoftware.Chassis;

namespace EasyFinance.Application.Features.CompanyInvoiceService
{
    public interface ICompanyInvoiceService
    {
        Task<AppResponse<ICollection<CompanyInvoiceResponseDTO>>> GetAllAsync(Guid projectId);
        Task<AppResponse<CompanyInvoiceResponseDTO>> GetByIdAsync(Guid projectId, Guid incomeId);
        Task<AppResponse<CompanyInvoiceResponseDTO>> CreateAsync(User user, Guid projectId, CompanyInvoiceRequestDTO invoiceDto);
        Task<AppResponse<CompanyInvoiceResponseDTO>> UpdateAsync(Guid projectId, Guid incomeId, CompanyInvoiceRequestDTO invoiceDto);
        Task<AppResponse> DeleteAsync(Guid projectId, Guid incomeId);
        Task<AppResponse<CompanyInvoiceResponseDTO>> PayAsync(Guid projectId, Guid incomeId);
        Task<AppResponse<CompanyInvoiceResponseDTO>> ReverseAsync(Guid projectId, Guid incomeId);
        Task<AppResponse<CompanyInvoiceSummaryResponseDTO>> GetSummaryAsync(Guid projectId);
    }
}
