using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

namespace Lovis
{
    public sealed class MsfsPumpFailureWriter : IDisposable
    {
        private readonly Dictionary<uint, string> operations = new Dictionary<uint, string>();
        private IntPtr connection;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryW(string path);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_Open(out IntPtr handle, string name, IntPtr window,
            uint message, IntPtr signal, uint config);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_Close(IntPtr handle);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_AddToDataDefinition(IntPtr handle, uint definition,
            string name, string units, uint type, float epsilon, uint datum);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_SetDataOnSimObject(IntPtr handle, uint definition,
            uint objectId, uint flags, uint arrayCount, uint unitSize, ref double data);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetLastSentPacketID(IntPtr handle, out uint packet);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetNextDispatch(IntPtr handle, out IntPtr data, out uint size);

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

        public MsfsPumpFailureWriter(string libraryPath, int engine)
        {
            if (engine != 1 && engine != 2)
                throw new ArgumentOutOfRangeException("engine");
            if (IntPtr.Size != 8)
                throw new PlatformNotSupportedException("Use 64-bit PowerShell.");
            if (!File.Exists(libraryPath))
                throw new FileNotFoundException("SimConnect client DLL not found.", libraryPath);
            if (LoadLibraryW(Path.GetFullPath(libraryPath)) == IntPtr.Zero)
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Cannot load SimConnect.");
            Check(SimConnect_Open(out connection, "LoVis pump-failure test writer",
                IntPtr.Zero, 0, IntPtr.Zero, 0), "Connect to MSFS");
            try
            {
                Track(SimConnect_AddToDataDefinition(connection, 1,
                    "L:Lovis_Fail_EngFPump" + engine, "number", 4, 0, uint.MaxValue),
                    "Define pump failure");
                Track(SimConnect_AddToDataDefinition(connection, 2,
                    "L:Lovis_Fail_Eng" + engine, "number", 4, 0, uint.MaxValue),
                    "Define engine failure");
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        public void Set(bool failed)
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsPumpFailureWriter");
            double value = failed ? 1 : 0;
            Track(SimConnect_SetDataOnSimObject(connection, 1, 0, 0, 1, sizeof(double), ref value),
                failed ? "Inject pump failure" : "Clear test pump failure");
        }

        public void SetEngineFailure(bool failed)
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsPumpFailureWriter");
            double value = failed ? 1 : 0;
            Track(SimConnect_SetDataOnSimObject(connection, 2, 0, 0, 1, sizeof(double), ref value),
                failed ? "Inject engine failure" : "Clear test engine failure");
        }

        public void CheckMessages()
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsPumpFailureWriter");
            while (true)
            {
                IntPtr data;
                uint size;
                int result = SimConnect_GetNextDispatch(connection, out data, out size);
                if (result == unchecked((int)0x80004005))
                    return;
                Check(result, "Receive SimConnect response");
                if (size < 12)
                    throw new InvalidDataException("Truncated SimConnect message.");
                int type = Marshal.ReadInt32(data, 8);
                if (type == 0)
                    return;
                if (type == 3)
                    throw new IOException("MSFS disconnected during the pump test.");
                if (type == 1)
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
            }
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
