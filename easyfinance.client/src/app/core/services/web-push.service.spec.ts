import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { FeatureFlag } from '../enums/feature-flag';
import { WebPushDeviceType } from '../enums/web-push-device-type';
import { WebPushSubscriptionRequest } from '../models/web-push-subscription-request';
import { WebPushService } from './web-push.service';
import { UserService } from './user.service';

interface PushSubscriptionStub {
  endpoint: string;
  unsubscribe: () => Promise<boolean>;
}

interface TestRegistration {
  pushManager: {
    getSubscription: () => Promise<PushSubscriptionStub>;
  };
}

interface TestableWebPushService {
  getPublicKey(): Promise<string | null>;
  isWebPushSupported(): boolean;
  requestPermission(promptForDeniedPermission: boolean): Promise<NotificationPermission>;
  getServiceWorkerRegistration(): Promise<TestRegistration>;
  toRequestPayload(...args: unknown[]): WebPushSubscriptionRequest | null;
  hasSyncedSubscription(...args: unknown[]): boolean;
  markSubscriptionAsSynced(...args: unknown[]): void;
  unsubscribeBrowserSubscription(): Promise<void>;
}

describe('WebPushService', () => {
  let service: WebPushService;
  let testable: TestableWebPushService;
  let httpMock: HttpTestingController;

  const user = {
    id: 'user-1',
    enabled: true,
    notificationChannels: ['Push'],
    enabledFeatures: [FeatureFlag.WebPush]
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        WebPushService,
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: {} },
        { provide: UserService, useValue: { loggedUser$: of(user) } }
      ]
    });
    service = TestBed.inject(WebPushService);
    testable = service as unknown as TestableWebPushService;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads the VAPID public key from the API-prefixed route', async () => {
    const result = testable.getPublicKey();

    const request = httpMock.expectOne('/api/push/public-key');
    expect(request.request.method).toBe('GET');
    request.flush({ publicKey: 'test-public-key' });

    await expectAsync(result).toBeResolvedTo('test-public-key');
  });

  it('subscribes through the API-prefixed route', async () => {
    const subscription = {
      endpoint: 'https://push.example/subscription',
      unsubscribe: jasmine.createSpy('unsubscribe').and.returnValue(Promise.resolve(true))
    };
    const registration = {
      pushManager: {
        getSubscription: () => Promise.resolve(subscription)
      }
    };

    spyOn(testable, 'isWebPushSupported').and.returnValue(true);
    spyOn(testable, 'requestPermission').and.returnValue(Promise.resolve('granted'));
    spyOn(testable, 'getServiceWorkerRegistration').and.returnValue(Promise.resolve(registration));
    spyOn(testable, 'toRequestPayload').and.returnValue({
      endpoint: subscription.endpoint,
      p256dh: 'p256dh',
      auth: 'auth',
      userAgent: 'test-agent',
      deviceType: WebPushDeviceType.Pwa,
      permissionStatus: 'granted'
    });
    spyOn(testable, 'hasSyncedSubscription').and.returnValue(false);
    spyOn(testable, 'markSubscriptionAsSynced');

    const result = service.initializeForCurrentUser();
    await new Promise(resolve => setTimeout(resolve));

    const request = httpMock.expectOne('/api/push/subscribe');
    expect(request.request.method).toBe('POST');
    request.flush(null);

    await result;
  });

  it('unsubscribes through the API-prefixed route', async () => {
    const subscription = {
      endpoint: 'https://push.example/subscription',
      unsubscribe: jasmine.createSpy('unsubscribe').and.returnValue(Promise.resolve(true))
    };
    const registration = {
      pushManager: {
        getSubscription: () => Promise.resolve(subscription)
      }
    };
    spyOnProperty(navigator, 'serviceWorker', 'get').and.returnValue({
      getRegistration: () => Promise.resolve(registration)
    } as unknown as ServiceWorkerContainer);

    const result = testable.unsubscribeBrowserSubscription();
    await new Promise(resolve => setTimeout(resolve));

    const request = httpMock.expectOne('/api/push/unsubscribe');
    expect(request.request.method).toBe('DELETE');
    request.flush(null);

    await result;
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });
});
