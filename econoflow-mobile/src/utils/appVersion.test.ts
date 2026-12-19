import { getAppVersionInfo } from './appVersion';

const mockApplication: { version: string | null; build: string | null } = {
  version: '1.2.3',
  build: '42',
};

jest.mock('expo-application', () => ({
  get nativeApplicationVersion() {
    return mockApplication.version;
  },
  get nativeBuildVersion() {
    return mockApplication.build;
  },
}));

describe('getAppVersionInfo', () => {
  beforeEach(() => {
    mockApplication.version = '1.2.3';
    mockApplication.build = '42';
  });

  it('returns the version and build reported by the installed binary', () => {
    expect(getAppVersionInfo()).toEqual({ version: '1.2.3', build: '42' });
  });

  it('keeps a missing build as null instead of inventing one', () => {
    mockApplication.build = null;
    expect(getAppVersionInfo()).toEqual({ version: '1.2.3', build: null });
  });
});
