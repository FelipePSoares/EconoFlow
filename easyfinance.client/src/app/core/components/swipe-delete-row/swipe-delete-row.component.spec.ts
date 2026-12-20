import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { SwipeDeleteRowComponent } from './swipe-delete-row.component';

describe('SwipeDeleteRowComponent', () => {
  let fixture: ComponentFixture<SwipeDeleteRowComponent>;
  let component: SwipeDeleteRowComponent;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SwipeDeleteRowComponent],
      providers: [...provideTranslateService()]
    }).compileComponents();

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', { ButtonDelete: 'Delete', ButtonArchive: 'Archive' });
    translateService.use('en');

    fixture = TestBed.createComponent(SwipeDeleteRowComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('triggerAction', () => {
    it('should emit actionTriggered', () => {
      let emitted = false;
      component.actionTriggered.subscribe(() => emitted = true);

      component.triggerAction();

      expect(emitted).toBeTrue();
    });

    it('should close the panel when triggered', () => {
      component.offset.set(-70);
      component.isOpen.set(true);

      component.triggerAction();

      expect(component.offset()).toBe(0);
      expect(component.isOpen()).toBeFalse();
    });

    it('should not emit while disabled', () => {
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      let emitted = false;
      component.actionTriggered.subscribe(() => emitted = true);

      component.triggerAction();

      expect(emitted).toBeFalse();
    });
  });

  describe('action button', () => {
    it('should label the delete action for screen readers', () => {
      const actionBtn = el.querySelector('.swipe-action-btn') as HTMLButtonElement;

      expect(actionBtn.getAttribute('aria-label')).toBe('Delete');
    });

    it('should label the archive action for screen readers', () => {
      fixture.componentRef.setInput('actionIcon', 'archive');
      fixture.detectChanges();
      const actionBtn = el.querySelector('.swipe-action-btn') as HTMLButtonElement;

      expect(actionBtn.getAttribute('aria-label')).toBe('Archive');
    });

    it('should be disabled while the row is disabled', () => {
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      const actionBtn = el.querySelector('.swipe-action-btn') as HTMLButtonElement;

      expect(actionBtn.disabled).toBeTrue();
    });
  });

  describe('onPointerDown', () => {
    function makePointerDownEvent(target: Element, currentTarget: HTMLElement): PointerEvent {
      return {
        clientX: 200,
        clientY: 50,
        pointerId: 1,
        target,
        currentTarget,
        preventDefault: () => { /* no-op */ }
      } as unknown as PointerEvent;
    }

    it('should call setPointerCapture immediately for non-interactive targets', () => {
      // Bug: deferred implementation never calls setPointerCapture in onPointerDown
      const wrapper = el.querySelector('.swipe-wrapper') as HTMLElement;
      const setCaptureSpy = spyOn(wrapper, 'setPointerCapture');
      const content = el.querySelector('.swipe-content') as HTMLElement;

      component.onPointerDown(makePointerDownEvent(content, wrapper));

      expect(setCaptureSpy).toHaveBeenCalledWith(1);
    });

    it('should NOT call setPointerCapture when the tap target is a button', () => {
      const wrapper = el.querySelector('.swipe-wrapper') as HTMLElement;
      const setCaptureSpy = spyOn(wrapper, 'setPointerCapture');
      const actionBtn = el.querySelector('.swipe-action-btn') as HTMLElement;

      component.onPointerDown(makePointerDownEvent(actionBtn, wrapper));

      expect(setCaptureSpy).not.toHaveBeenCalled();

      // A subsequent move also must not start the drag
      component.onPointerMove({
        clientX: 188,
        clientY: 51,
        currentTarget: wrapper,
        preventDefault: () => { /* no-op */ }
      } as unknown as PointerEvent);

      expect(setCaptureSpy).not.toHaveBeenCalled();
    });

    it('should not start dragging while disabled', () => {
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      const wrapper = el.querySelector('.swipe-wrapper') as HTMLElement;
      const setCaptureSpy = spyOn(wrapper, 'setPointerCapture');
      const content = el.querySelector('.swipe-content') as HTMLElement;

      component.onPointerDown(makePointerDownEvent(content, wrapper));

      expect(setCaptureSpy).not.toHaveBeenCalled();
    });
  });

  describe('when disabled', () => {
    it('should close an open row', () => {
      component.offset.set(-70);
      component.isOpen.set(true);

      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();

      expect(component.offset()).toBe(0);
      expect(component.isOpen()).toBeFalse();
    });

    it('should ignore pointer moves after a drag is interrupted by disabling', () => {
      const wrapper = el.querySelector('.swipe-wrapper') as HTMLElement;
      const content = el.querySelector('.swipe-content') as HTMLElement;
      spyOn(wrapper, 'setPointerCapture');
      component.onPointerDown({
        clientX: 200,
        clientY: 50,
        pointerId: 1,
        target: content,
        currentTarget: wrapper,
        preventDefault: () => { /* no-op */ }
      } as unknown as PointerEvent);
      component.onPointerMove({
        clientX: 140,
        clientY: 50,
        currentTarget: wrapper,
        preventDefault: () => { /* no-op */ }
      } as unknown as PointerEvent);
      expect(component.offset()).toBe(-60);

      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      component.onPointerMove({
        clientX: 80,
        clientY: 50,
        currentTarget: wrapper,
        preventDefault: () => { /* no-op */ }
      } as unknown as PointerEvent);
      component.onPointerUp();

      expect(component.offset()).toBe(0);
      expect(component.isOpen()).toBeFalse();
    });
  });

  describe('close', () => {
    it('should reset offset and isOpen to default', () => {
      component.offset.set(-70);
      component.isOpen.set(true);

      component.close();

      expect(component.offset()).toBe(0);
      expect(component.isOpen()).toBeFalse();
    });
  });
});
