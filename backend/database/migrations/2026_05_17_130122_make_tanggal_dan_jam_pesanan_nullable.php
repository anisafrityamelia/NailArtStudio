<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('pesanan', function (Blueprint $table) {
            $table->date('tanggal_pesanan')->nullable()->change();
            $table->time('jam_pesanan')->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::table('pesanan')->whereNull('tanggal_pesanan')->orWhereNull('jam_pesanan')->exists()) {
            throw new RuntimeException('Rollback dibatalkan karena ada pesanan tanpa tanggal atau jam.');
        }

        Schema::table('pesanan', function (Blueprint $table) {
            $table->date('tanggal_pesanan')->nullable(false)->change();
            $table->time('jam_pesanan')->nullable(false)->change();
        });
    }
};
