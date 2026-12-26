import { fakeAsync, tick } from '@angular/core/testing';
import { HttpResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';
import { BoardService } from '../../../services';
import { ToastService } from '../../../shared/components';
import { AttachmentResponse } from '../../../shared/models';
import { PictureDraft } from './picture-draft';

describe('PictureDraft', () => {
  let service: jasmine.SpyObj<BoardService>;
  let toast: jasmine.SpyObj<ToastService>;

  const picture = (id: string) => ({ id, url: 'data:,' }) as AttachmentResponse;
  const file = (name: string) => new File(['picked'], name, { type: 'image/jpeg' });

  function draft(saved: AttachmentResponse[] = []): PictureDraft {
    const made = new PictureDraft(service, toast, saved);
    made.shrink = () => Promise.resolve(new Blob(['jpeg']));
    return made;
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<BoardService>('BoardService', ['upload', 'removeAttachment']);
    service.removeAttachment.and.returnValue(of(undefined));
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['error']);
  });

  it('refuses a fifth picture with the limit message and uploads nothing', fakeAsync(() => {
    const full = draft(['1', '2', '3', '4'].map(picture));
    full.add('les_1', [file('e.jpg')]);
    tick();
    expect(toast.error).toHaveBeenCalledOnceWith('You can add up to 4 pictures.');
    expect(full.tiles().length).toBe(0);
    expect(service.upload).not.toHaveBeenCalled();
  }));

  it('takes the first that fit, two uploads at a time', fakeAsync(() => {
    const answers: Subject<HttpResponse<AttachmentResponse>>[] = [];
    service.upload.and.callFake(() => {
      answers.push(new Subject());
      return answers[answers.length - 1];
    });
    const some = draft([picture('1')]);
    some.add('les_1', ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'].map(file));
    tick();
    expect(toast.error).toHaveBeenCalledOnceWith('You can add up to 4 pictures.');
    expect(some.tiles().length).toBe(3);
    expect(answers.length).toBe(2);
    expect(some.busy()).toBeTrue();
    for (let i = 0; i < answers.length; i++) {
      answers[i].next(new HttpResponse({ body: picture(`bat_${i}`) }));
      answers[i].complete();
      tick();
    }
    expect(some.ids()).toEqual(['1', 'bat_0', 'bat_1', 'bat_2']);
    expect(some.busy()).toBeFalse();
  }));

  it('deletes its own upload when taken off, and a saved picture only leaves the list', fakeAsync(() => {
    service.upload.and.returnValue(of(new HttpResponse({ body: picture('bat_new') })));
    const some = draft([picture('bat_saved')]);
    some.add('les_1', [file('a.jpg')]);
    tick();
    some.remove('bat_saved');
    expect(service.removeAttachment).not.toHaveBeenCalled();
    some.remove('bat_new');
    expect(service.removeAttachment).toHaveBeenCalledOnceWith('bat_new');
    expect(some.ids()).toEqual([]);
  }));

  it('aborts an upload that is removed', fakeAsync(() => {
    const answer = new Subject<HttpResponse<AttachmentResponse>>();
    service.upload.and.returnValue(answer);
    const some = draft();
    some.add('les_1', [file('a.jpg')]);
    tick();
    some.removeTile(some.tiles()[0].key);
    expect(answer.observed).toBeFalse();
    expect(some.tiles()).toEqual([]);
  }));
});
