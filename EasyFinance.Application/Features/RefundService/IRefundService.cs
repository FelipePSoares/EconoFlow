using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.AccessControl;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.JsonPatch;

namespace EasyFinance.Application.Features.RefundService
{
    public interface IRefundService
    {
        Task<AppResponse<ICollection<RefundResponseDTO>>> GetAsync(Guid projectId, Guid categoryId, Guid expenseId);
        Task<AppResponse<RefundResponseDTO>> CreateAsync(User user, Guid projectId, Guid categoryId, Guid expenseId, RefundRequestDTO refundDto);
        Task<AppResponse<RefundResponseDTO>> UpdateAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId, JsonPatchDocument<RefundRequestDTO> refundDto);
        Task<AppResponse> DeleteAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId);
        Task<AppResponse> RestoreAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId);
        Task<AppResponse> RemoveLinkAsync(User user);
    }
}
