import { TestBed } from '@angular/core/testing';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AttachmentService } from './attachment.service';
import { CourseCacheService } from './course-cache.service';
import { environment } from '../../environments/environment';

describe('AttachmentService', () => {
  let service: AttachmentService;
  let http: HttpTestingController;
  let bust: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AttachmentService);
    http = TestBed.inject(HttpTestingController);
    bust = spyOn(TestBed.inject(CourseCacheService), 'bustFreshness');
  });

  afterEach(() => http.verify());

  it('posts one multipart part named file, the JPEG carrying the picked name, and reports progress', () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const events: HttpEventType[] = [];
    let body: unknown;
    service.upload('exr_1', jpeg, 'IMG_1234.HEIC').subscribe(event => {
      events.push(event.type);
      if (event.type === HttpEventType.Response) body = event.body;
    });

    const req = http.expectOne(`${environment.apiUrl}/v1/exercises/exr_1/attachments`);
    expect(req.request.method).toBe('POST');
    expect(req.request.reportProgress).toBeTrue();
    const form = req.request.body as FormData;
    expect(form instanceof FormData).toBeTrue();
    const parts: string[] = [];
    form.forEach((_value, key) => parts.push(key));
    expect(parts).toEqual(['file']);
    const part = form.get('file') as File;
    expect(part.name).toBe('IMG_1234.HEIC');
    expect(part.type).toBe('image/jpeg');
    expect(part.size).toBe(3);
    // No content type set by hand: the browser writes the multipart boundary.
    expect(req.request.headers.has('Content-Type')).toBeFalse();

    req.event({ type: HttpEventType.UploadProgress, loaded: 1, total: 3 });
    expect(bust).not.toHaveBeenCalled();
    const response = { submissionId: 'sub_1', attachment: { id: 'att_1' } };
    req.flush(response, { status: 201, statusText: 'Created' });

    expect(events).toContain(HttpEventType.UploadProgress);
    expect(events[events.length - 1]).toBe(HttpEventType.Response);
    expect(body).toEqual(response);
    expect(bust).toHaveBeenCalledTimes(1);
  });

  it('removes a photo with a DELETE to its own address', () => {
    service.remove('att_1').subscribe();
    const req = http.expectOne(`${environment.apiUrl}/v1/attachments/att_1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(bust).toHaveBeenCalledTimes(1);
  });
});
