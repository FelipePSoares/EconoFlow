using System;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Application.Features.ProjectService;
using FluentAssertions;
using FpsSoftware.Chassis;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace EasyFinance.Application.Tests
{
    /// <summary>
    /// Locks the service surface the company invoice controller is written against. These
    /// reflection assertions compile before the workflow slice exists, so the red run proves
    /// the slice is missing instead of only proving the test file does not compile.
    /// </summary>
    public class CompanyBackendContractTests
    {
        private const string InterfaceTypeName =
            "EasyFinance.Application.Features.CompanyInvoiceService.ICompanyInvoiceService";

        private const string ImplementationTypeName =
            "EasyFinance.Application.Features.CompanyInvoiceService.CompanyInvoiceService";

        [Fact]
        public void CompanyInvoiceService_ShouldExistAndBeRegistered()
        {
            var assembly = typeof(ApplicationServiceRegistration).Assembly;
            var interfaceType = assembly.GetType(InterfaceTypeName);
            var implementationType = assembly.GetType(ImplementationTypeName);

            interfaceType.Should().NotBeNull("the workflow slice has its own company invoice service contract");
            interfaceType!.IsInterface.Should().BeTrue();
            interfaceType.IsPublic.Should().BeTrue();

            implementationType.Should().NotBeNull();
            implementationType!.IsClass.Should().BeTrue();
            implementationType.IsPublic.Should().BeTrue();

            var services = new ServiceCollection();
            services.AddApplicationServices("company-backend-contract-salt");

            services.Should().Contain(descriptor =>
                descriptor.ServiceType == interfaceType &&
                descriptor.ImplementationType == implementationType);
        }

        [Fact]
        public void ProjectService_ShouldExposeSetCompanyAsync()
        {
            var method = typeof(ProjectService).GetMethod(
                "SetCompanyAsync",
                [typeof(Guid), typeof(CompanyProjectRequestDTO)]);

            method.Should().NotBeNull("the company mode route is served through ProjectService");
            method!.ReturnType.Should().Be(typeof(Task<AppResponse<ProjectResponseDTO>>));
        }
    }
}
