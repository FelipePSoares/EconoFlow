import { apiClient } from './client';
import type {
  UserProject,
  CreateProjectRequest,
  PatchOperation,
  TaxYearSettingsRequest,
  CompanyProjectResponse,
} from './types';

export const getProjects = () =>
  apiClient.get<UserProject[]>('/api/Projects');

export const getProject = (id: string) =>
  apiClient.get<UserProject>(`/api/Projects/${id}`);

export const createProject = (data: CreateProjectRequest) =>
  apiClient.post<UserProject>('/api/Projects', data);

export const patchProject = (id: string, ops: PatchOperation[]) =>
  apiClient.patch<UserProject>(`/api/Projects/${id}`, ops);

export const archiveProject = (id: string) =>
  apiClient.put(`/api/Projects/${id}/archive`);

export const putTaxYearSettings = (id: string, data: TaxYearSettingsRequest) =>
  apiClient.put(`/api/Projects/${id}/settings/tax-year`, data);

/** Dedicated company-mode route; generic project create/patch never carries it. */
export const putCompanyMode = (id: string, isCompany: boolean) =>
  apiClient.put<CompanyProjectResponse>(`/api/Projects/${id}/company`, { isCompany });
