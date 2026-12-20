using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Server.Controllers;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace EasyFinance.Server.Tests
{
    /// <summary>
    /// Locks the HTTP surface of the company invoice workflow before it exists. Reflection
    /// keeps the assertions compilable during the red run; the controllers' behaviour is
    /// covered by the typed integration tests added alongside the implementation.
    /// </summary>
    public class CompanyBackendApiContractTests
    {
        private static Type CompanyInvoicesControllerType =>
            typeof(ProjectsController).Assembly.GetType("EasyFinance.Server.Controllers.CompanyInvoicesController")!;

        [Fact]
        public void CompanyInvoicesController_ShouldExposeTheContractRoutes()
        {
            var type = CompanyInvoicesControllerType;

            type.Should().NotBeNull("the dedicated company invoice controller is part of the slice");
            type!.GetCustomAttribute<RouteAttribute>()!.Template
                .Should().Be("api/Projects/{projectId}/CompanyInvoices");

            var actual = new List<(string Verb, string Template)>();
            foreach (var method in type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            {
                var get = method.GetCustomAttribute<HttpGetAttribute>();
                if (get != null)
                    actual.Add(("GET", get.Template ?? string.Empty));

                var post = method.GetCustomAttribute<HttpPostAttribute>();
                if (post != null)
                    actual.Add(("POST", post.Template ?? string.Empty));

                var put = method.GetCustomAttribute<HttpPutAttribute>();
                if (put != null)
                    actual.Add(("PUT", put.Template ?? string.Empty));

                var delete = method.GetCustomAttribute<HttpDeleteAttribute>();
                if (delete != null)
                    actual.Add(("DELETE", delete.Template ?? string.Empty));
            }

            var expected = new List<(string Verb, string Template)>
            {
                ("GET", string.Empty),
                ("GET", "summary"),
                ("GET", "{incomeId:guid}"),
                ("POST", string.Empty),
                ("POST", "{incomeId:guid}/pay"),
                ("POST", "{incomeId:guid}/reverse"),
                ("PUT", "{incomeId:guid}"),
                ("DELETE", "{incomeId:guid}")
            };

            actual.OrderBy(route => route.Verb).ThenBy(route => route.Template)
                .Should().Equal(expected.OrderBy(route => route.Verb).ThenBy(route => route.Template));
        }

        [Fact]
        public void CompanyInvoicesController_ShouldTakeTheInvoiceBodiesAsCompanyInvoiceRequest()
        {
            var type = CompanyInvoicesControllerType;
            type.Should().NotBeNull();

            var create = type!.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .Single(method => method.GetCustomAttribute<HttpPostAttribute>() != null
                    && method.GetParameters().Any(parameter => parameter.ParameterType == typeof(CompanyInvoiceRequestDTO)));
            var update = type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .Single(method => method.GetCustomAttribute<HttpPutAttribute>() != null
                    && method.GetParameters().Any(parameter => parameter.ParameterType == typeof(CompanyInvoiceRequestDTO)));

            create.GetParameters().Should().Contain(parameter =>
                parameter.ParameterType == typeof(CompanyInvoiceRequestDTO) &&
                parameter.GetCustomAttribute<FromBodyAttribute>() != null);
            update.GetParameters().Should().Contain(parameter =>
                parameter.ParameterType == typeof(CompanyInvoiceRequestDTO) &&
                parameter.GetCustomAttribute<FromBodyAttribute>() != null);
        }

        [Fact]
        public void ProjectsController_ShouldExposeTheCompanyModePutRoute()
        {
            var method = typeof(ProjectsController)
                .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .SingleOrDefault(candidate =>
                    candidate.GetCustomAttribute<HttpPutAttribute>()?.Template == "{projectId}/company");

            method.Should().NotBeNull("PUT api/Projects/{projectId}/company toggles the company mode");
            method!.GetParameters().Should().Contain(parameter =>
                parameter.ParameterType == typeof(CompanyProjectRequestDTO) &&
                parameter.GetCustomAttribute<FromBodyAttribute>() != null);
        }
    }
}
