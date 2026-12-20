using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Application.Mappers
{
    public static class RefundMap
    {
        public static ICollection<RefundResponseDTO> ToDTO(this ICollection<Refund> refunds) => refunds.Select(p => p.ToDTO()).ToList();
        public static IEnumerable<RefundResponseDTO> ToDTO(this IEnumerable<Refund> refunds) => refunds.Select(p => p.ToDTO());

        public static RefundResponseDTO ToDTO(this Refund refund)
        {
            ArgumentNullException.ThrowIfNull(refund);

            return new RefundResponseDTO()
            {
                Id = refund.Id,
                Name = refund.Name,
                Date = refund.Date,
                Amount = refund.Amount,
            };
        }

        public static RefundRequestDTO ToRequestDTO(this Refund refund)
        {
            ArgumentNullException.ThrowIfNull(refund);

            return new RefundRequestDTO()
            {
                Name = refund.Name,
                Date = refund.Date,
                Amount = refund.Amount,
            };
        }

        public static Refund FromDTO(this RefundRequestDTO refundDTO, Guid expenseId)
        {
            ArgumentNullException.ThrowIfNull(refundDTO);

            return new Refund(
                name: refundDTO.Name,
                date: refundDTO.Date,
                amount: refundDTO.Amount,
                expenseId: expenseId);
        }

        public static Refund FromDTO(this RefundRequestDTO refundDTO, Refund refund)
        {
            ArgumentNullException.ThrowIfNull(refundDTO);
            ArgumentNullException.ThrowIfNull(refund);

            refund.SetName(refundDTO.Name);
            refund.SetDate(refundDTO.Date);
            refund.SetAmount(refundDTO.Amount);
            return refund;
        }
    }
}
