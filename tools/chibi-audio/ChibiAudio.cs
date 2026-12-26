// ChibiAudio.cs — Zero-dependency Windows WASAPI Loopback real-time FFT / beat / BPM analyzer
// Purely local & privacy-safe: never records, saves, or uploads audio — emits compact numeric JSON lines only.
// Compile: csc.exe /nologo /optimize /target:exe /out:chibi-audio.exe ChibiAudio.cs

using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

namespace ChibiAudio {
    internal static class Native {
        public const int CLSCTX_ALL = 23;
        public const int eRender = 0;
        public const int eConsole = 0;
        public const int AUDCLNT_SHAREMODE_SHARED = 0;
        public const uint AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
        public const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;

        public static readonly Guid CLSID_MMDeviceEnumerator = new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
        public static readonly Guid IID_IMMDeviceEnumerator = new Guid("A95664D2-9614-4F35-A746-DE8DB63617E6");
        public static readonly Guid IID_IAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
        public static readonly Guid IID_IAudioCaptureClient = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        public struct WAVEFORMATEX {
            public ushort wFormatTag;
            public ushort nChannels;
            public uint nSamplesPerSec;
            public uint nAvgBytesPerSec;
            public ushort nBlockAlign;
            public ushort wBitsPerSample;
            public ushort cbSize;
        }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IMMDeviceEnumerator {
            int NotImpl1();
            [PreserveSig]
            int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IMMDevice {
            [PreserveSig]
            int Activate([MarshalAs(UnmanagedType.LPStruct)] Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IAudioClient {
            [PreserveSig]
            int Initialize(int ShareMode, uint StreamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr AudioSessionGuid);
            int GetBufferSize();
            int GetStreamLatency();
            int GetCurrentPadding();
            int IsFormatSupported();
            [PreserveSig]
            int GetMixFormat(out IntPtr ppDeviceFormat);
            int GetDevicePeriod();
            [PreserveSig]
            int Start();
            [PreserveSig]
            int Stop();
            int Reset();
            int SetEventHandle();
            [PreserveSig]
            int GetService([MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
        }

        [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IAudioCaptureClient {
            [PreserveSig]
            int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
            [PreserveSig]
            int ReleaseBuffer(uint NumFramesRead);
            [PreserveSig]
            int GetNextPacketSize(out uint pNumFramesInNextPacket);
        }

        [DllImport("ole32.dll")]
        public static extern int CoInitializeEx(IntPtr pvReserved, uint dwCoInit);
        [DllImport("ole32.dll")]
        public static extern int CoCreateInstance([MarshalAs(UnmanagedType.LPStruct)] Guid rclsid, IntPtr pUnkOuter, uint dwClsContext, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IMMDeviceEnumerator ppv);
        [DllImport("ole32.dll")]
        public static extern void CoTaskMemFree(IntPtr pv);
    }

    internal static class Program {
        private const int FFT_SIZE = 1024;
        private static readonly double[] Window = new double[FFT_SIZE];
        private static readonly float[] Ring = new float[FFT_SIZE];
        private static int RingPos = 0;

        private static void InitWindow() {
            for (int i = 0; i < FFT_SIZE; i++) {
                Window[i] = 0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (FFT_SIZE - 1)));
            }
        }

        // In-place radix-2 Cooley-Tukey FFT
        private static void FFT(double[] re, double[] im) {
            int n = re.Length;
            int j = 0;
            for (int i = 1; i < n; i++) {
                int bit = n >> 1;
                for (; (j & bit) != 0; bit >>= 1) j ^= bit;
                j ^= bit;
                if (i < j) {
                    double tr = re[i]; re[i] = re[j]; re[j] = tr;
                    double ti = im[i]; im[i] = im[j]; im[j] = ti;
                }
            }
            for (int len = 2; len <= n; len <<= 1) {
                double ang = -2.0 * Math.PI / len;
                double wlenR = Math.Cos(ang), wlenI = Math.Sin(ang);
                for (int i = 0; i < n; i += len) {
                    double wR = 1.0, wI = 0.0;
                    for (int k = 0; k < len / 2; k++) {
                        int u = i + k, v = i + k + len / 2;
                        double vr = re[v] * wR - im[v] * wI;
                        double vi = re[v] * wI + im[v] * wR;
                        re[v] = re[u] - vr; im[v] = im[u] - vi;
                        re[u] += vr; im[u] += vi;
                        double nwR = wR * wlenR - wI * wlenI;
                        wI = wR * wlenI + wI * wlenR;
                        wR = nwR;
                    }
                }
            }
        }

        [MTAThread]
        static int Main() {
            InitWindow();
            Native.CoInitializeEx(IntPtr.Zero, 0);

            Native.IMMDeviceEnumerator enumerator;
            int hr = Native.CoCreateInstance(Native.CLSID_MMDeviceEnumerator, IntPtr.Zero, Native.CLSCTX_ALL, Native.IID_IMMDeviceEnumerator, out enumerator);
            if (hr != 0 || enumerator == null) {
                Console.WriteLine("{\"ok\":false,\"error\":\"no_enumerator\"}");
                return 1;
            }

            Native.IMMDevice device;
            hr = enumerator.GetDefaultAudioEndpoint(Native.eRender, Native.eConsole, out device);
            if (hr != 0 || device == null) {
                Console.WriteLine("{\"ok\":false,\"error\":\"no_render_device\"}");
                return 1;
            }

            object clientObj;
            hr = device.Activate(Native.IID_IAudioClient, Native.CLSCTX_ALL, IntPtr.Zero, out clientObj);
            if (hr != 0 || clientObj == null) {
                Console.WriteLine("{\"ok\":false,\"error\":\"activate_failed\"}");
                return 1;
            }
            var client = (Native.IAudioClient)clientObj;

            IntPtr pFmt;
            hr = client.GetMixFormat(out pFmt);
            if (hr != 0 || pFmt == IntPtr.Zero) {
                Console.WriteLine("{\"ok\":false,\"error\":\"no_mix_format\"}");
                return 1;
            }

            var fmt = (Native.WAVEFORMATEX)Marshal.PtrToStructure(pFmt, typeof(Native.WAVEFORMATEX));
            int sampleRate = (int)fmt.nSamplesPerSec;
            int channels = Math.Max(1, (int)fmt.nChannels);
            int bits = fmt.wBitsPerSample;
            int blockAlign = Math.Max(1, (int)fmt.nBlockAlign);
            bool isFloat = (fmt.wFormatTag == 3) || (fmt.wFormatTag == 0xFFFE && bits == 32);

            hr = client.Initialize(Native.AUDCLNT_SHAREMODE_SHARED, Native.AUDCLNT_STREAMFLAGS_LOOPBACK, 10000000, 0, pFmt, IntPtr.Zero);
            Native.CoTaskMemFree(pFmt);
            if (hr != 0) {
                Console.WriteLine("{\"ok\":false,\"error\":\"init_failed\",\"hr\":" + hr + "}");
                return 1;
            }

            object capObj;
            hr = client.GetService(Native.IID_IAudioCaptureClient, out capObj);
            if (hr != 0 || capObj == null) {
                Console.WriteLine("{\"ok\":false,\"error\":\"no_capture_service\"}");
                return 1;
            }
            var cap = (Native.IAudioCaptureClient)capObj;
            hr = client.Start();
            if (hr != 0) {
                Console.WriteLine("{\"ok\":false,\"error\":\"start_failed\"}");
                return 1;
            }

            double[] re = new double[FFT_SIZE];
            double[] im = new double[FFT_SIZE];
            double prevFluxEnergy = 0;
            double emaFlux = 0.01;
            double emaBass = 0.01;
            double lastEmitMs = 0;
            double lastBeatMs = 0;
            var beatIntervals = new Queue<double>();
            double bpmEst = 112.0;
            double binHz = sampleRate / (double)FFT_SIZE;
            var sw = System.Diagnostics.Stopwatch.StartNew();

            var inv = CultureInfo.InvariantCulture;
            Console.WriteLine("{\"ok\":true,\"ready\":true,\"sr\":" + sampleRate + ",\"ch\":" + channels + ",\"bits\":" + bits + ",\"isFloat\":" + (isFloat ? "true" : "false") + "}");

            while (true) {
                uint packetLen;
                if (cap.GetNextPacketSize(out packetLen) != 0) break;
                while (packetLen > 0) {
                    IntPtr pData; uint frames; uint flags; ulong devPos; ulong qpc;
                    if (cap.GetBuffer(out pData, out frames, out flags, out devPos, out qpc) != 0) break;
                    bool silent = (flags & Native.AUDCLNT_BUFFERFLAGS_SILENT) != 0 || pData == IntPtr.Zero;
                    if (silent) {
                        for (uint i = 0; i < frames; i++) {
                            Ring[RingPos] = 0f;
                            RingPos = (RingPos + 1) % FFT_SIZE;
                        }
                    } else if (isFloat && bits == 32) {
                        int total = (int)frames * channels;
                        float[] tmp = new float[total];
                        Marshal.Copy(pData, tmp, 0, total);
                        for (int i = 0; i < (int)frames; i++) {
                            float s = 0f;
                            int off = i * channels;
                            for (int c = 0; c < channels; c++) s += tmp[off + c];
                            Ring[RingPos] = s / channels;
                            RingPos = (RingPos + 1) % FFT_SIZE;
                        }
                    } else if (bits == 16) {
                        int total = (int)frames * channels;
                        short[] tmp = new short[total];
                        Marshal.Copy(pData, tmp, 0, total);
                        for (int i = 0; i < (int)frames; i++) {
                            float s = 0f;
                            int off = i * channels;
                            for (int c = 0; c < channels; c++) s += tmp[off + c] / 32768f;
                            Ring[RingPos] = s / channels;
                            RingPos = (RingPos + 1) % FFT_SIZE;
                        }
                    }
                    cap.ReleaseBuffer(frames);
                    if (cap.GetNextPacketSize(out packetLen) != 0) break;
                }

                double nowMs = sw.Elapsed.TotalMilliseconds;
                if (nowMs - lastEmitMs >= 55.0) {
                    lastEmitMs = nowMs;
                    double sumSq = 0;
                    for (int i = 0; i < FFT_SIZE; i++) {
                        float sample = Ring[(RingPos + i) % FFT_SIZE];
                        sumSq += sample * sample;
                        re[i] = sample * Window[i];
                        im[i] = 0.0;
                    }
                    double rms = Math.Sqrt(sumSq / FFT_SIZE);
                    FFT(re, im);

                    double bassSum = 0, midSum = 0, trebSum = 0;
                    int bassCnt = 0, midCnt = 0, trebCnt = 0;
                    int half = FFT_SIZE / 2;
                    for (int b = 1; b < half; b++) {
                        double freq = b * binHz;
                        double mag = Math.Sqrt(re[b] * re[b] + im[b] * im[b]) / (FFT_SIZE * 0.25);
                        if (freq >= 35 && freq < 210) { bassSum += mag; bassCnt++; }
                        else if (freq >= 210 && freq < 2000) { midSum += mag; midCnt++; }
                        else if (freq >= 2000 && freq <= 11000) { trebSum += mag; trebCnt++; }
                    }
                    double bass = bassCnt > 0 ? Math.Min(1.0, (bassSum / bassCnt) * 2.8) : 0;
                    double mid = midCnt > 0 ? Math.Min(1.0, (midSum / midCnt) * 4.5) : 0;
                    double treble = trebCnt > 0 ? Math.Min(1.0, (trebSum / trebCnt) * 7.5) : 0;

                    double beatEnergy = bass * 0.72 + mid * 0.28;
                    double flux = Math.Max(0.0, beatEnergy - prevFluxEnergy);
                    prevFluxEnergy = beatEnergy;
                    emaFlux = emaFlux * 0.90 + flux * 0.10;
                    emaBass = emaBass * 0.94 + bass * 0.06;

                    bool active = rms > 0.004;
                    bool beat = false;
                    if (active && flux > Math.Max(0.032, emaFlux * 1.95) && bass > Math.Max(0.08, emaBass * 1.05) && (nowMs - lastBeatMs) > 250.0) {
                        beat = true;
                        double dtMs = nowMs - lastBeatMs;
                        lastBeatMs = nowMs;
                        if (dtMs >= 300.0 && dtMs <= 1100.0) {
                            beatIntervals.Enqueue(dtMs);
                            while (beatIntervals.Count > 10) beatIntervals.Dequeue();
                            if (beatIntervals.Count >= 3) {
                                var arr = beatIntervals.ToArray();
                                Array.Sort(arr);
                                double med = arr[arr.Length / 2];
                                double rawBpm = 60000.0 / med;
                                while (rawBpm < 72.0) rawBpm *= 2.0;
                                while (rawBpm > 176.0) rawBpm *= 0.5;
                                bpmEst = bpmEst * 0.65 + rawBpm * 0.35;
                            }
                        }
                    }

                    // Decay nicely when audio goes silent
                    double energy = Math.Min(1.0, rms * 4.5);
                    Console.WriteLine(
                        "{\"rms\":" + rms.ToString("0.000", inv) +
                        ",\"energy\":" + energy.ToString("0.00", inv) +
                        ",\"bass\":" + bass.ToString("0.00", inv) +
                        ",\"mid\":" + mid.ToString("0.00", inv) +
                        ",\"treble\":" + treble.ToString("0.00", inv) +
                        ",\"flux\":" + flux.ToString("0.00", inv) +
                        ",\"beat\":" + (beat ? "true" : "false") +
                        ",\"bpm\":" + Math.Round(bpmEst).ToString(inv) +
                        ",\"active\":" + (active ? "true" : "false") + "}"
                    );
                }
                Thread.Sleep(12);
            }
            client.Stop();
            return 0;
        }
    }
}
