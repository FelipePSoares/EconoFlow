using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.JsonPatch;

namespace EasyFinance.Application.Features.IncomeService
{
    public interface IIncomeService
    {
        AppResponse<ICollection<IncomeResponseDTO>> GetAll(Guid projectId);
        AppResponse<ICollection<IncomeResponseDTO>> Get(Guid projectId, DateOnly from, DateOnly to);
        Task<AppResponse<ICollection<IncomeResponseDTO>>> GetAsync(Guid projectId, int year);
        AppResponse<IncomeResponseDTO> GetById(Guid projectId, Guid incomeId);
        Task<AppResponse<IncomeResponseDTO>> CreateAsync(User user, Guid projectId, IncomeRequestDTO incomeDto);
        Task<AppResponse<IncomeResponseDTO>> UpdateAsync(Income income);
        Task<AppResponse<IncomeResponseDTO>> UpdateAsync(User user, Guid projectId, Guid incomeId, JsonPatchDocument<IncomeRequestDTO> incomeDto);
        Task<AppResponse> DeleteAsync(Guid projectId, Guid incomeId);
        Task<AppResponse> RestoreAsync(Guid projectId, Guid incomeId);
        Task<AppResponse> RemoveLinkAsync(User user);
    }
}
