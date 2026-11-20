using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace Lovis
{
    public sealed class MsfsTelemetry : IDisposable
    {
        private const int DataOffset = 40; // Packed SIMCONNECT_RECV_SIMOBJECT_DATA header.
        private const uint NumericDefinition = 1;
        private const uint TitleDefinition = 2;
        private const int NoMessage = unchecked((int)0x80004005);
        private readonly Dictionary<uint, string> operations = new Dictionary<uint, string>();
        private readonly int fieldCount;
        private IntPtr connection;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryW(string path);

        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_Open(out IntPtr handle, string name,
            IntPtr window, uint message, IntPtr signal, uint config);

        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_Close(IntPtr handle);

        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_AddToDataDefinition(IntPtr handle, uint definition,
            string name, string units, uint type, float epsilon, uint datum);

        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_RequestDataOnSimObject(IntPtr handle, uint request,
            uint definition, uint objectId, uint period, uint flags, uint origin, uint interval, uint limit);

        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetNextDispatch(IntPtr handle, out IntPtr data, out uint size);

        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetLastSentPacketID(IntPtr handle, out uint packet);

        public MsfsTelemetry(string libraryPath, string[] names, string[] units)
        {
            if (names.Length == 0 || names.Length != units.Length)
                throw new ArgumentException("SimVar names and units must have equal, nonzero lengths.");
            if (IntPtr.Size != 8)
                throw new PlatformNotSupportedException("Use 64-bit PowerShell and a 64-bit SimConnect client.");
            if (!File.Exists(libraryPath))
                throw new FileNotFoundException("SimConnect client DLL not found.", libraryPath);
            if (LoadLibraryW(Path.GetFullPath(libraryPath)) == IntPtr.Zero)
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Cannot load the SimConnect client.");

            Check(SimConnect_Open(out connection, "LoVis read-only telemetry",
                IntPtr.Zero, 0, IntPtr.Zero, 0), "Connect to MSFS");
            fieldCount = names.Length;
            try
            {
                for (int i = 0; i < names.Length; i++)
                    Track(SimConnect_AddToDataDefinition(connection, NumericDefinition,
                        names[i], units[i], 4, 0, uint.MaxValue), "Define " + names[i]);
                Track(SimConnect_AddToDataDefinition(connection, TitleDefinition,
                    "TITLE", null, 9, 0, uint.MaxValue), "Define aircraft TITLE");
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        private static void Check(int result, string operation)
        {
            if (result < 0)
                throw new InvalidOperationException(operation + " failed: HRESULT 0x" +
                    result.ToString("X8"), Marshal.GetExceptionForHR(result));
        }

        private void Track(int result, string operation)
        {
            Check(result, operation);
            uint packet;
            Check(SimConnect_GetLastSentPacketID(connection, out packet), "Track SimConnect request");
            operations[packet] = operation;
        }

        public static double[] DecodeNumericPacket(IntPtr data, uint size, int count)
        {
            if (count < 1 || count > 1000)
                throw new ArgumentOutOfRangeException("count");
            if (size < DataOffset + count * sizeof(double) ||
                Marshal.ReadInt32(data, 36) != count)
                throw new InvalidDataException("Incomplete or unexpected SimConnect numeric payload.");
            double[] values = new double[count];
            Marshal.Copy(IntPtr.Add(data, DataOffset), values, 0, count);
            foreach (double value in values)
                if (double.IsNaN(value) || double.IsInfinity(value))
                    throw new InvalidDataException("SimConnect returned a non-finite numeric reading.");
            return values;
        }

        public double[] ReadSnapshot(out string title)
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsTelemetry");
            Track(SimConnect_RequestDataOnSimObject(connection, NumericDefinition,
                NumericDefinition, 0, 1, 0, 0, 0, 0), "Read numeric snapshot");
            Track(SimConnect_RequestDataOnSimObject(connection, TitleDefinition,
                TitleDefinition, 0, 1, 0, 0, 0, 0), "Read aircraft TITLE");
            double[] values = null;
            title = null;
            Stopwatch timer = Stopwatch.StartNew();
            while (timer.Elapsed.TotalSeconds < 10)
            {
                IntPtr data;
                uint size;
                int result = SimConnect_GetNextDispatch(connection, out data, out size);
                if (result == NoMessage)
                {
                    Thread.Sleep(20);
                    continue;
                }
                Check(result, "Receive SimConnect data");
                if (size < 12)
                    throw new InvalidDataException("Truncated SimConnect message header.");
                int message = Marshal.ReadInt32(data, 8);
                if (message == 1)
                {
                    if (size < 24)
                        throw new InvalidDataException("Truncated SimConnect exception.");
                    uint packet = unchecked((uint)Marshal.ReadInt32(data, 16));
                    string operation;
                    if (!operations.TryGetValue(packet, out operation))
                        operation = "unknown request " + packet;
                    throw new InvalidOperationException("SimConnect exception " +
                        Marshal.ReadInt32(data, 12) + " during " + operation +
                        " (parameter index " + Marshal.ReadInt32(data, 20) + ").");
                }
                if (message == 3)
                    throw new IOException("MSFS disconnected while reading telemetry.");
                if (message == 8)
                {
                    if (size < DataOffset)
                        throw new InvalidDataException("Truncated SimConnect data header.");
                    int request = Marshal.ReadInt32(data, 12);
                    if (request == NumericDefinition)
                        values = DecodeNumericPacket(data, size, fieldCount);
                    else if (request == TitleDefinition)
                    {
                        if (size < DataOffset + 256)
                            throw new InvalidDataException("Truncated aircraft TITLE.");
                        title = Marshal.PtrToStringAnsi(IntPtr.Add(data, DataOffset), 256).TrimEnd('\0');
                        if (String.IsNullOrWhiteSpace(title))
                            throw new InvalidDataException("MSFS returned an empty aircraft TITLE.");
                    }
                    if (values != null && title != null)
                        return values;
                }
                if (message == 0)
                    Thread.Sleep(20);
            }
            throw new TimeoutException("No complete live snapshot within 10 seconds. " +
                "Check that MSFS is responsive and an aircraft is loaded. No cached readings returned.");
        }

        public void Dispose()
        {
            if (connection != IntPtr.Zero)
            {
                IntPtr handle = connection;
                connection = IntPtr.Zero;
                Check(SimConnect_Close(handle), "Close SimConnect");
            }
        }
    }
}
