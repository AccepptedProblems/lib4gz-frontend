import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BoardService } from './board.service';
import { CourseCacheService } from './course-cache.service';
import { environment } from '../../environments/environment';

describe('BoardService', () => {
  const api = `${environment.apiUrl}/v1`;
  let service: BoardService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(BoardService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the board of a lesson from the server every time, past the cache', () => {
    const cached = spyOn(TestBed.inject(CourseCacheService), 'cachedGet');
    service.get('les_1').subscribe();
    service.get('les_1').subscribe();
    const calls = http.match(`${api}/lessons/les_1/board`);
    expect(calls.map(c => c.request.method)).toEqual(['GET', 'GET']);
    expect(cached).not.toHaveBeenCalled();
  });

  it('pins a note', () => {
    const body = { x: 500, y: 400, color: 'PINK' as const, content: 'Hello', attachmentIds: [] };
    service.pin('les_1', body).subscribe();
    const call = http.expectOne(`${api}/lessons/les_1/board/notes`);
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual(body);
    call.flush({});
  });

  it('moves a note', () => {
    service.move('bnt_1', { x: 300, y: 200 }).subscribe();
    const call = http.expectOne(`${api}/board-notes/bnt_1/position`);
    expect(call.request.method).toBe('PUT');
    expect(call.request.body).toEqual({ x: 300, y: 200 });
    call.flush({});
  });

  it('reads, changes and deletes one note', () => {
    service.getNote('bnt_1').subscribe();
    service.updateNote('bnt_1', { content: 'Hi', color: 'BLUE', attachmentIds: ['bat_1'] }).subscribe();
    service.removeNote('bnt_1').subscribe();
    const calls = http.match(`${api}/board-notes/bnt_1`);
    expect(calls.map(c => c.request.method)).toEqual(['GET', 'PATCH', 'DELETE']);
    expect(calls[1].request.body).toEqual({ content: 'Hi', color: 'BLUE', attachmentIds: ['bat_1'] });
  });

  it('gives and takes back a reaction', () => {
    service.react('bnt_1', 'LOVE').subscribe();
    service.unreact('bnt_1', 'LOVE').subscribe();
    const calls = http.match(`${api}/board-notes/bnt_1/reactions/LOVE`);
    expect(calls.map(c => c.request.method)).toEqual(['PUT', 'DELETE']);
  });

  it('uploads a picture as one `file` part, with progress, and deletes one', () => {
    service.upload('les_1', new Blob(['jpeg']), 'a.png').subscribe();
    const upload = http.expectOne(`${api}/lessons/les_1/board/attachments`);
    expect(upload.request.method).toBe('POST');
    expect(upload.request.reportProgress).toBeTrue();
    expect(((upload.request.body as FormData).get('file') as File).name).toBe('a.png');
    upload.flush({});

    service.removeAttachment('bat_1').subscribe();
    const remove = http.expectOne(`${api}/board-attachments/bat_1`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
  });

  it('reads, adds, changes and deletes comments, with the cursor for the earlier ones', () => {
    service.comments('bnt_1').subscribe();
    service.comments('bnt_1', 'cur_1').subscribe();
    const [first, earlier] = http.match(r => r.method === 'GET' && r.url === `${api}/board-notes/bnt_1/comments`);
    expect(first.request.params.toString()).toBe('limit=50');
    expect(earlier.request.params.toString()).toBe('limit=50&cursor=cur_1');

    const body = { content: 'Hi', replyToId: null, attachmentIds: [] };
    service.addComment('bnt_1', body).subscribe();
    expect(http.expectOne(`${api}/board-notes/bnt_1/comments`).request.body).toEqual(body);

    service.updateComment('bcm_1', { content: 'New', attachmentIds: [] }).subscribe();
    service.removeComment('bcm_1').subscribe();
    expect(http.match(`${api}/board-comments/bcm_1`).map(c => c.request.method)).toEqual(['PATCH', 'DELETE']);

    service.reactComment('bcm_1', 'WOW').subscribe();
    service.unreactComment('bcm_1', 'WOW').subscribe();
    expect(http.match(`${api}/board-comments/bcm_1/reactions/WOW`).map(c => c.request.method)).toEqual(['PUT', 'DELETE']);
  });

  it('asks for the people `@` may name', () => {
    service.people('les_1', 'bi').subscribe();
    const call = http.expectOne(r => r.url === `${api}/lessons/les_1/board/people`);
    expect(call.request.params.get('q')).toBe('bi');
    expect(call.request.params.get('limit')).toBe('8');
  });
});
