import { classifyCommandFailure, withFailureKind, rejectedCommandError } from '../commandFailureKind.util';

/** UC-5075: kargo/platform komut hatasının kesin ret mi belirsiz mi olduğu */
describe('classifyCommandFailure', () => {
    it('türü bilinmeyen hata belirsizdir (eski davranış güvenli tarafa)', () => {
        expect(classifyCommandFailure(new Error('socket hang up'))).toBe('uncertain');
        expect(classifyCommandFailure('metin')).toBe('uncertain');
        expect(classifyCommandFailure(undefined)).toBe('uncertain');
        expect(classifyCommandFailure(null)).toBe('uncertain');
    });

    it('tipli doğrulama, kimlik ve yetki hataları kesin rettir', () => {
        for (const type of ['VALIDATION_ERROR', 'AUTH_ERROR', 'CANCEL_NOT_AUTHORIZED', 'LABEL_ALREADY_ISSUED']) {
            expect(classifyCommandFailure({ type, statusCode: 0 })).toBe('rejected');
        }
    });

    it('zaman aşımı, ağ ve hız sınırı belirsizdir', () => {
        for (const type of ['TIMEOUT', 'NETWORK_ERROR', 'RATE_LIMIT']) {
            expect(classifyCommandFailure({ type, statusCode: 400 })).toBe('uncertain');
        }
    });

    it('409 (kayıt zaten var) belirsizdir: karşıda açılmış iş olabilir', () => {
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 409 })).toBe('uncertain');
        expect(classifyCommandFailure({ statusCode: 409 })).toBe('uncertain');
    });

    it('4xx kesin ret; 408, 429 ve 5xx belirsiz', () => {
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 400 })).toBe('rejected');
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 404 })).toBe('rejected');
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 408 })).toBe('uncertain');
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 429 })).toBe('uncertain');
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 500 })).toBe('uncertain');
        expect(classifyCommandFailure({ type: 'API_ERROR', statusCode: 503 })).toBe('uncertain');
        expect(classifyCommandFailure({ statusCode: 422 })).toBe('rejected');
    });

    it('açık failureKind her şeyden önce gelir', () => {
        expect(classifyCommandFailure({ failureKind: 'rejected' })).toBe('rejected');
        expect(classifyCommandFailure({ failureKind: 'uncertain', statusCode: 400 })).toBe('uncertain');
        expect(classifyCommandFailure({ failureKind: 'başka' , statusCode: 500 })).toBe('uncertain');
    });

    it('sarılmış hatada türü cause zincirinden okur', () => {
        const inner = { type: 'VALIDATION_ERROR', statusCode: 0 };
        expect(classifyCommandFailure(withFailureKind(new Error('Failed to create shipment: x'), inner))).toBe('rejected');
        const timeout = { type: 'TIMEOUT', statusCode: 0 };
        expect(classifyCommandFailure(withFailureKind(new Error('Failed to create shipment: x'), timeout))).toBe('uncertain');
    });

    it('withFailureKind mesajı ve hata nesnesini korur', () => {
        const outer = new Error('Failed to create shipment: y');
        const result = withFailureKind(outer, { statusCode: 400 });
        expect(result).toBe(outer);
        expect(result.message).toBe('Failed to create shipment: y');
        expect((result as any).failureKind).toBe('rejected');
    });

    it('rejectedCommandError kesin ret işaretli hata üretir', () => {
        const error = rejectedCommandError('Aras username is required');
        expect(error).toBeInstanceOf(Error);
        expect(error.message).toBe('Aras username is required');
        expect(classifyCommandFailure(error)).toBe('rejected');
    });
});
