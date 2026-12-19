import * as Application from 'expo-application';

export interface AppVersionInfo {
  version: string | null;
  build: string | null;
}

/** Reads the version and build number of the installed native application. */
export function getAppVersionInfo(): AppVersionInfo {
  return {
    version: Application.nativeApplicationVersion ?? null,
    build: Application.nativeBuildVersion ?? null,
  };
}
