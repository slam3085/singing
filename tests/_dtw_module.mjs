function dtwDistance(u, r) {
        if (u.isPause && r.isPause) return 0;
        if (u.isPause !== r.isPause) return 4;
        const err = 100 * (u.midi - r.midi);
        return Math.min((err / CENTS_THRESHOLD) ** 2, 9);
    }
function dtwAlign(usr, ref) {
        if (usr.length === 0 || ref.length === 0) return [];
        const n = usr.length, m = ref.length;
        const W = Math.max(DTW_WINDOW_SEC, 0.15 * usr[n-1].t,
            Math.abs(usr[n-1].t - ref[m-1].t), Math.abs(usr[0].t - ref[0].t));
        // Две строки стоимостей. Знак шага задаёт направление, модуль — длину серии.
        const steps = Array.from({length:n+1}, () => new Int8Array(m+1));
        let prev = new Float64Array(m+1).fill(Infinity);
        let row = new Float64Array(m+1);
        prev[0] = 0;
        for (let i=1; i<=n; i++) {
            row.fill(Infinity);
            for (let j=1; j<=m; j++) {
                if (Math.abs(usr[i-1].t-ref[j-1].t) > W+1e-8) continue;
                let best = prev[j-1], step = 0;
                if (prev[j] < best && steps[i-1][j] < MAX_DTW_RUN) {
                    best = prev[j];
                    step = Math.max(0,steps[i-1][j])+1;
                }
                if (row[j-1] < best && steps[i][j-1] > -MAX_DTW_RUN) {
                    best = row[j-1];
                    step = Math.min(0,steps[i][j-1])-1;
                }
                row[j] = best + dtwDistance(usr[i-1],ref[j-1]);
                steps[i][j] = step;
            }
            [prev,row] = [row,prev];
        }
        if (!Number.isFinite(prev[m])) return [];
        const path = [];
        for (let i=n,j=m; i>0 && j>0;) {
            path.push([i,j]);
            const step = steps[i][j];
            if (step >= 0) i--;
            if (step <= 0) j--;
        }
        path.reverse();
        return path;
    }
const CENTS_THRESHOLD = 50, DTW_WINDOW_SEC = 0.5, MAX_DTW_RUN = 2;
export { dtwDistance, dtwAlign };
